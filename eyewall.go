package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"sync"
	"time"
)

var eyewallBaseURL = "https://api.eyewallanalytics.com/v1"

var errNotFound = errors.New("not found")

const (
	eyewallCacheTTL        = 30 * time.Minute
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

func eyewallGetRaw(path string, ttl time.Duration) (json.RawMessage, error) {
	if item, ok := eyewallCache.get(path); ok {
		if item.status == http.StatusNotFound {
			return nil, errNotFound
		}
		return json.RawMessage(item.body), nil
	}

	req, err := http.NewRequest(http.MethodGet, eyewallBaseURL+path, nil)
	if err != nil {
		return nil, fmt.Errorf("building EyeWall request: %w", err)
	}
	req.Header.Set("User-Agent", "nhl-stats/1.0")

	resp, err := httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("EyeWall API request failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotFound {
		eyewallCache.set(path, http.StatusNotFound, nil, eyewallNotFoundTTL)
		return nil, errNotFound
	}

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("EyeWall API returned status %d for %s", resp.StatusCode, path)
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, eyewallMaxBodySize))
	if err != nil {
		return nil, fmt.Errorf("reading EyeWall API response: %w", err)
	}
	if !json.Valid(body) {
		return nil, fmt.Errorf("invalid JSON from EyeWall API for %s", path)
	}

	eyewallCache.set(path, http.StatusOK, body, ttl)
	return json.RawMessage(body), nil
}

func fetchTeamLines(teamAbbrev string) (json.RawMessage, error) {
	return eyewallGetRaw(fmt.Sprintf("/nhl/teams/%s/projected-lines", teamAbbrev), eyewallCacheTTL)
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
