package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"strings"
	"sync"
	"time"
)

var eyewallBaseURL = "https://api.eyewallanalytics.com/v1"

var errNotFound = errors.New("not found")

const (
	eyewallCacheTTL        = 30 * time.Minute
	eyewallFallbackTTL     = 2 * time.Minute
	eyewallNotFoundTTL     = 15 * time.Minute
	eyewallMaxBodySize     = 4 << 20 // 4 MiB
	eyewallCacheMaxEntries = 512
)

type cacheItem struct {
	body      []byte
	status    int
	expiresAt time.Time
}

type ttlCache struct {
	mu         sync.RWMutex
	maxEntries int
	items      map[string]cacheItem
}

func newTTLCache() *ttlCache {
	return newBoundedTTLCache(eyewallCacheMaxEntries)
}

func newBoundedTTLCache(maxEntries int) *ttlCache {
	return &ttlCache{
		maxEntries: maxEntries,
		items:      make(map[string]cacheItem),
	}
}

func (c *ttlCache) get(key string) (cacheItem, bool) {
	now := time.Now()
	c.mu.RLock()
	item, ok := c.items[key]
	c.mu.RUnlock()
	if !ok {
		return cacheItem{}, false
	}
	if now.After(item.expiresAt) {
		c.mu.Lock()
		if cur, exists := c.items[key]; exists && now.After(cur.expiresAt) {
			delete(c.items, key)
		}
		c.mu.Unlock()
		return cacheItem{}, false
	}
	return item, true
}

func (c *ttlCache) set(key string, status int, body []byte, ttl time.Duration) {
	var copied []byte
	if body != nil {
		copied = make([]byte, len(body))
		copy(copied, body)
	}
	now := time.Now()
	c.mu.Lock()
	if c.maxEntries > 0 && len(c.items) >= c.maxEntries {
		for k, v := range c.items {
			if now.After(v.expiresAt) {
				delete(c.items, k)
			}
		}
		if _, exists := c.items[key]; !exists && len(c.items) >= c.maxEntries {
			var oldestKey string
			var oldestExpiry time.Time
			first := true
			for k, v := range c.items {
				if first || v.expiresAt.Before(oldestExpiry) {
					oldestKey = k
					oldestExpiry = v.expiresAt
					first = false
				}
			}
			if !first {
				delete(c.items, oldestKey)
			}
		}
	}
	c.items[key] = cacheItem{
		body:      copied,
		status:    status,
		expiresAt: now.Add(ttl),
	}
	c.mu.Unlock()
}

var eyewallCache = newTTLCache()

func eyewallFetchRaw(path string) ([]byte, int, error) {
	req, err := http.NewRequest(http.MethodGet, eyewallBaseURL+path, nil)
	if err != nil {
		return nil, 0, fmt.Errorf("building EyeWall request: %w", err)
	}
	req.Header.Set("User-Agent", "nhl-stats/1.0")

	resp, err := httpClient.Do(req)
	if err != nil {
		return nil, 0, fmt.Errorf("EyeWall API request failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotFound {
		return nil, http.StatusNotFound, errNotFound
	}

	if resp.StatusCode != http.StatusOK {
		return nil, resp.StatusCode, fmt.Errorf("EyeWall API returned status %d for %s", resp.StatusCode, path)
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, eyewallMaxBodySize))
	if err != nil {
		return nil, 0, fmt.Errorf("reading EyeWall API response: %w", err)
	}
	if !json.Valid(body) {
		return nil, 0, fmt.Errorf("invalid JSON from EyeWall API for %s", path)
	}

	return body, http.StatusOK, nil
}

func eyewallGetRaw(path string, ttl time.Duration) (json.RawMessage, error) {
	if item, ok := eyewallCache.get(path); ok {
		if item.status == http.StatusNotFound {
			return nil, errNotFound
		}
		return json.RawMessage(item.body), nil
	}

	body, status, err := eyewallFetchRaw(path)
	if status == http.StatusNotFound {
		eyewallCache.set(path, http.StatusNotFound, nil, eyewallNotFoundTTL)
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}

	eyewallCache.set(path, http.StatusOK, body, ttl)
	return json.RawMessage(body), nil
}

func enrichTeamLinesWithFaceoffs(raw []byte) ([]byte, bool) {
	var payload map[string]any
	if err := json.Unmarshal(raw, &payload); err != nil {
		return raw, true
	}
	data, ok := payload["data"].(map[string]any)
	if !ok {
		return raw, true
	}
	gameIDFloat, ok := data["basisGameId"].(float64)
	if !ok || gameIDFloat <= 0 {
		return raw, true
	}
	gameID := int(gameIDFloat)

	forwardLines, ok := data["forwardLines"].([]any)
	if !ok || len(forwardLines) == 0 {
		return raw, true
	}

	needsFaceoffs := false
	for _, lineItem := range forwardLines {
		line, ok := lineItem.(map[string]any)
		if !ok {
			continue
		}
		players, ok := line["players"].([]any)
		if !ok || len(players) == 0 {
			continue
		}
		centerCount := 0
		for _, pItem := range players {
			p, ok := pItem.(map[string]any)
			if !ok {
				continue
			}
			pos, _ := p["position"].(string)
			if strings.ToUpper(pos) == "C" {
				centerCount++
			}
		}
		if centerCount != 1 {
			needsFaceoffs = true
			break
		}
	}
	if !needsFaceoffs {
		return raw, true
	}

	counts, err := fetchGameFaceoffCounts(gameID)
	if err != nil {
		log.Printf("nhl-stats: failed to fetch faceoff counts for game %d: %v", gameID, err)
		return raw, false
	}

	for _, lineItem := range forwardLines {
		line, ok := lineItem.(map[string]any)
		if !ok {
			continue
		}
		players, ok := line["players"].([]any)
		if !ok {
			continue
		}
		for _, pItem := range players {
			p, ok := pItem.(map[string]any)
			if !ok {
				continue
			}
			if idFloat, ok := p["id"].(float64); ok && idFloat > 0 {
				p["faceoffsTaken"] = counts[int(idFloat)]
			}
		}
	}

	enriched, err := json.Marshal(payload)
	if err != nil {
		log.Printf("nhl-stats: failed to marshal enriched lines for game %d: %v", gameID, err)
		return raw, false
	}
	return enriched, true
}

func fetchTeamLines(teamAbbrev string) (json.RawMessage, error) {
	path := fmt.Sprintf("/nhl/teams/%s/projected-lines", teamAbbrev)
	if item, ok := eyewallCache.get(path); ok {
		if item.status == http.StatusNotFound {
			return nil, errNotFound
		}
		return json.RawMessage(item.body), nil
	}

	body, status, err := eyewallFetchRaw(path)
	if status == http.StatusNotFound {
		eyewallCache.set(path, http.StatusNotFound, nil, eyewallNotFoundTTL)
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}

	body, enrichedOK := enrichTeamLinesWithFaceoffs(body)
	ttl := eyewallCacheTTL
	if !enrichedOK {
		ttl = eyewallFallbackTTL
	}
	eyewallCache.set(path, http.StatusOK, body, ttl)
	return json.RawMessage(body), nil
}

func fetchTeamCap(teamAbbrev string) (json.RawMessage, error) {
	return eyewallGetRaw(fmt.Sprintf("/nhl/teams/%s/contracts", teamAbbrev), eyewallCacheTTL)
}

func fetchLeagueCap() (json.RawMessage, error) {
	return eyewallGetRaw("/nhl/contracts/teams", eyewallCacheTTL)
}

func fetchPlayerContract(playerID string) (json.RawMessage, error) {
	return eyewallGetRaw(fmt.Sprintf("/nhl/players/%s/contracts", playerID), eyewallCacheTTL)
}

func isValidTeamAbbrev(s string) bool {
	if len(s) < 2 || len(s) > 4 {
		return false
	}
	for i := 0; i < len(s); i++ {
		if s[i] < 'A' || s[i] > 'Z' {
			return false
		}
	}
	return true
}

func isValidNumericID(s string) bool {
	if len(s) < 1 || len(s) > 12 {
		return false
	}
	for i := 0; i < len(s); i++ {
		if s[i] < '0' || s[i] > '9' {
			return false
		}
	}
	return true
}

func isValidSeriesLetter(s string) bool {
	return len(s) == 1 && s[0] >= 'A' && s[0] <= 'O'
}
