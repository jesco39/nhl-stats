package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

func TestDetermineSeasonStatus(t *testing.T) {
	now := time.Date(2026, 4, 17, 12, 0, 0, 0, time.UTC)

	tests := []struct {
		name     string
		sched    *ScheduleNowResponse
		carousel *CarouselResponse
		now      time.Time
		want     SeasonStatus
	}{
		{
			name: "regular season with projected carousel",
			sched: &ScheduleNowResponse{
				GameWeek: []ScheduleDay{
					{Date: "2026-12-29", Games: []ScheduleGame{{ID: 1, GameType: 2, GameState: "FUT"}}},
				},
			},
			carousel: &CarouselResponse{
				SeasonID:     20262027,
				CurrentRound: 1,
				Rounds: []CarouselRound{
					{
						RoundNumber: 1,
						Series: []CarouselSeries{
							{SeriesLetter: "A", NeededToWin: 4, TopSeed: CarouselSeed{Wins: 0}, BottomSeed: CarouselSeed{Wins: 0}},
						},
					},
				},
			},
			now: time.Date(2026, 12, 29, 12, 0, 0, 0, time.UTC),
			want: SeasonStatus{
				SeasonID:         "20262027",
				PlayoffsActive:   false,
				BracketAvailable: false,
				CurrentRound:     0,
			},
		},
		{
			name: "regular season week with future playoff games stays in standings",
			sched: &ScheduleNowResponse{
				GameWeek: []ScheduleDay{
					{Date: "2026-04-17", Games: []ScheduleGame{{ID: 10, GameType: 2, GameState: "FUT"}}},
					{Date: "2026-04-20", Games: []ScheduleGame{{ID: 11, GameType: 3, GameState: "FUT"}}},
				},
			},
			carousel: &CarouselResponse{
				SeasonID:     20252026,
				CurrentRound: 1,
				Rounds: []CarouselRound{
					{
						RoundNumber: 1,
						Series: []CarouselSeries{
							{SeriesLetter: "A", NeededToWin: 4, TopSeed: CarouselSeed{Wins: 0}, BottomSeed: CarouselSeed{Wins: 0}},
						},
					},
				},
			},
			now: now,
			want: SeasonStatus{
				SeasonID:         "20252026",
				PlayoffsActive:   false,
				BracketAvailable: false,
				CurrentRound:     0,
			},
		},
		{
			name: "playoff opener day activates playoffs when regular season is done",
			sched: &ScheduleNowResponse{
				GameWeek: []ScheduleDay{
					{Date: "2026-04-16", Games: []ScheduleGame{{ID: 12, GameType: 2, GameState: "OFF"}}},
					{Date: "2026-04-17", Games: []ScheduleGame{{ID: 13, GameType: 3, GameState: "FUT"}}},
				},
			},
			carousel: &CarouselResponse{
				SeasonID:     20252026,
				CurrentRound: 1,
				Rounds: []CarouselRound{
					{
						RoundNumber: 1,
						Series: []CarouselSeries{
							{SeriesLetter: "A", NeededToWin: 4, TopSeed: CarouselSeed{Wins: 0}, BottomSeed: CarouselSeed{Wins: 0}},
						},
					},
				},
			},
			now: now,
			want: SeasonStatus{
				SeasonID:         "20252026",
				PlayoffsActive:   true,
				BracketAvailable: true,
				CurrentRound:     1,
			},
		},
		{
			name: "preseason with empty carousel",
			sched: &ScheduleNowResponse{
				GameWeek: []ScheduleDay{
					{Date: "2026-09-25", Games: []ScheduleGame{{ID: 2, GameType: 1, GameState: "FUT"}}},
				},
			},
			carousel: nil,
			now:      time.Date(2026, 9, 25, 12, 0, 0, 0, time.UTC),
			want: SeasonStatus{
				SeasonID:         currentSeasonID(),
				PlayoffsActive:   false,
				BracketAvailable: false,
				CurrentRound:     0,
			},
		},
		{
			name: "live playoff game activates playoffs",
			sched: &ScheduleNowResponse{
				GameWeek: []ScheduleDay{
					{Date: "2027-04-20", Games: []ScheduleGame{{ID: 3, GameType: 3, GameState: "LIVE"}}},
				},
			},
			carousel: &CarouselResponse{
				SeasonID:     20262027,
				CurrentRound: 1,
				Rounds: []CarouselRound{
					{
						RoundNumber: 1,
						Series: []CarouselSeries{
							{SeriesLetter: "A", NeededToWin: 4, TopSeed: CarouselSeed{Wins: 0}, BottomSeed: CarouselSeed{Wins: 0}},
						},
					},
				},
			},
			now: time.Date(2027, 4, 20, 23, 0, 0, 0, time.UTC),
			want: SeasonStatus{
				SeasonID:         "20262027",
				PlayoffsActive:   true,
				BracketAvailable: true,
				CurrentRound:     1,
			},
		},
		{
			name: "active playoffs between rounds",
			sched: &ScheduleNowResponse{
				GameWeek: []ScheduleDay{},
			},
			carousel: &CarouselResponse{
				SeasonID:     20262027,
				CurrentRound: 2,
				Rounds: []CarouselRound{
					{
						RoundNumber: 1,
						Series: []CarouselSeries{
							{SeriesLetter: "A", NeededToWin: 4, WinningTeamID: 9, TopSeed: CarouselSeed{Wins: 4}, BottomSeed: CarouselSeed{Wins: 2}},
						},
					},
				},
			},
			now: time.Date(2027, 5, 2, 12, 0, 0, 0, time.UTC),
			want: SeasonStatus{
				SeasonID:         "20262027",
				PlayoffsActive:   true,
				BracketAvailable: true,
				CurrentRound:     2,
			},
		},
		{
			name: "offseason after stanley cup final decided",
			sched: &ScheduleNowResponse{
				GameWeek: []ScheduleDay{},
			},
			carousel: &CarouselResponse{
				SeasonID:     20252026,
				CurrentRound: 4,
				Rounds: []CarouselRound{
					{
						RoundNumber: 4,
						Series: []CarouselSeries{
							{SeriesLetter: "O", NeededToWin: 4, WinningTeamID: 13, TopSeed: CarouselSeed{Wins: 4}, BottomSeed: CarouselSeed{Wins: 2}},
						},
					},
				},
			},
			now: time.Date(2026, 7, 15, 12, 0, 0, 0, time.UTC),
			want: SeasonStatus{
				SeasonID:         "20252026",
				PlayoffsActive:   false,
				BracketAvailable: true,
				CurrentRound:     4,
			},
		},
		{
			name: "offseason right after cup won while recent playoff game still in schedule",
			sched: &ScheduleNowResponse{
				GameWeek: []ScheduleDay{
					{Date: "2026-06-20", Games: []ScheduleGame{{ID: 4, GameType: 3, GameState: "OFF"}}},
				},
			},
			carousel: &CarouselResponse{
				SeasonID:     20252026,
				CurrentRound: 4,
				Rounds: []CarouselRound{
					{
						RoundNumber: 4,
						Series: []CarouselSeries{
							{SeriesLetter: "O", NeededToWin: 4, WinningTeamID: 0, TopSeed: CarouselSeed{Wins: 4}, BottomSeed: CarouselSeed{Wins: 3}},
						},
					},
				},
			},
			now: time.Date(2026, 6, 21, 12, 0, 0, 0, time.UTC),
			want: SeasonStatus{
				SeasonID:         "20252026",
				PlayoffsActive:   false,
				BracketAvailable: true,
				CurrentRound:     4,
			},
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := determineSeasonStatus(tc.sched, tc.carousel, tc.now)
			if got != tc.want {
				t.Errorf("determineSeasonStatus() = %+v, want %+v", got, tc.want)
			}
		})
	}
}

func TestTTLCacheBoundsAndExpiry(t *testing.T) {
	c := newBoundedTTLCache(3)

	// Expired entry is deleted on get
	c.set("expired", http.StatusOK, []byte(`{}`), -time.Second)
	if _, ok := c.get("expired"); ok {
		t.Fatal("expected expired entry to miss")
	}
	c.mu.RLock()
	if _, exists := c.items["expired"]; exists {
		c.mu.RUnlock()
		t.Fatal("expected expired entry to be deleted on get")
	}
	c.mu.RUnlock()

	// Sweep cleans expired items before evicting live ones
	c.set("stale1", http.StatusOK, []byte(`{}`), -time.Second)
	c.set("live1", http.StatusOK, []byte(`{}`), 5*time.Minute)
	c.set("live2", http.StatusOK, []byte(`{}`), 10*time.Minute)
	c.set("live3", http.StatusOK, []byte(`{}`), 15*time.Minute)

	c.mu.RLock()
	gotLen := len(c.items)
	_, hasStale := c.items["stale1"]
	_, hasLive1 := c.items["live1"]
	c.mu.RUnlock()
	if gotLen != 3 {
		t.Fatalf("expected cache len 3 after sweep, got %d", gotLen)
	}
	if hasStale || !hasLive1 {
		t.Fatalf("expected stale1 swept and live1 retained (hasStale=%v, hasLive1=%v)", hasStale, hasLive1)
	}

	// When all entries are live, evicts soonest-expiring (live1)
	c.set("live4", http.StatusOK, []byte(`{}`), 20*time.Minute)
	c.mu.RLock()
	gotLen = len(c.items)
	_, hasLive1 = c.items["live1"]
	_, hasLive4 := c.items["live4"]
	c.mu.RUnlock()
	if gotLen != 3 {
		t.Fatalf("expected cache len 3 after eviction, got %d", gotLen)
	}
	if hasLive1 || !hasLive4 {
		t.Fatalf("expected live1 evicted and live4 stored (hasLive1=%v, hasLive4=%v)", hasLive1, hasLive4)
	}
}

func TestFetchSeasonStatusPartialFailure(t *testing.T) {
	var failCarousel atomic.Bool
	var carouselCalls atomic.Int32

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/schedule/now":
			w.Write([]byte(`{"gameWeek":[]}`))
		default:
			carouselCalls.Add(1)
			if failCarousel.Load() {
				http.Error(w, "upstream error", http.StatusInternalServerError)
				return
			}
			w.Write([]byte(fmt.Sprintf(`{"seasonId":%s,"currentRound":2,"rounds":[{"roundNumber":1,"series":[{"seriesLetter":"A","neededToWin":4,"winningTeamId":9,"topSeed":{"wins":4},"bottomSeed":{"wins":2}}]}]}`, currentSeasonID())))
		}
	}))
	defer srv.Close()

	origBase := nhlBaseURL
	nhlBaseURL = srv.URL
	seasonStatusMu.Lock()
	origCache := seasonStatusCache
	origFetched := seasonStatusFetchedAt
	origExp := seasonStatusExpiresAt
	seasonStatusCache = nil
	seasonStatusFetchedAt = time.Time{}
	seasonStatusExpiresAt = time.Time{}
	seasonStatusMu.Unlock()
	defer func() {
		nhlBaseURL = origBase
		seasonStatusMu.Lock()
		seasonStatusCache = origCache
		seasonStatusFetchedAt = origFetched
		seasonStatusExpiresAt = origExp
		seasonStatusMu.Unlock()
	}()

	// 1. Partial failure with empty cache returns degraded result but does NOT cache it
	failCarousel.Store(true)
	st, err := fetchSeasonStatus()
	if err != nil {
		t.Fatalf("expected degraded status on partial failure, got err: %v", err)
	}
	if st.BracketAvailable {
		t.Fatalf("expected bracketAvailable=false without carousel data, got %+v", st)
	}
	seasonStatusMu.RLock()
	cached := seasonStatusCache
	seasonStatusMu.RUnlock()
	if cached != nil {
		t.Fatal("expected partial failure NOT to be cached")
	}

	// 2. Subsequent healthy call recovers immediately and populates cache
	failCarousel.Store(false)
	st, err = fetchSeasonStatus()
	if err != nil {
		t.Fatalf("expected healthy status, got err: %v", err)
	}
	if !st.PlayoffsActive || !st.BracketAvailable {
		t.Fatalf("expected active playoffs from healthy response, got %+v", st)
	}

	// 3. Expire TTL and fail carousel again: returns lastGood status instead of degrading
	seasonStatusMu.Lock()
	seasonStatusFetchedAt = time.Now()
	seasonStatusExpiresAt = time.Now().Add(-time.Second)
	seasonStatusMu.Unlock()
	failCarousel.Store(true)

	callsBefore := carouselCalls.Load()
	st, err = fetchSeasonStatus()
	if err != nil {
		t.Fatalf("expected lastGood status on partial failure, got err: %v", err)
	}
	if carouselCalls.Load() <= callsBefore {
		t.Fatal("expected expired cache to retry upstream")
	}
	if !st.PlayoffsActive || !st.BracketAvailable {
		t.Fatalf("expected lastGood active playoffs preserved, got %+v", st)
	}
}

func TestFetchSeasonStatusRolloverAndCarousel404(t *testing.T) {
	var failSched atomic.Bool
	var carouselCalls atomic.Int32
	var carouselStatus atomic.Int32
	carouselStatus.Store(http.StatusNotFound)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/schedule/now":
			if failSched.Load() {
				http.Error(w, "schedule error", http.StatusInternalServerError)
				return
			}
			w.Write([]byte(`{"gameWeek":[]}`))
		default:
			carouselCalls.Add(1)
			code := int(carouselStatus.Load())
			if code != http.StatusOK {
				http.Error(w, "not found", code)
				return
			}
			w.Write([]byte(fmt.Sprintf(`{"seasonId":%s,"currentRound":2,"rounds":[{"roundNumber":1,"series":[{"seriesLetter":"A","neededToWin":4,"winningTeamId":9,"topSeed":{"wins":4},"bottomSeed":{"wins":2}}]}]}`, currentSeasonID())))
		}
	}))
	defer srv.Close()

	origBase := nhlBaseURL
	nhlBaseURL = srv.URL
	seasonStatusMu.Lock()
	origCache := seasonStatusCache
	origFetched := seasonStatusFetchedAt
	origExp := seasonStatusExpiresAt
	seasonStatusCache = nil
	seasonStatusFetchedAt = time.Time{}
	seasonStatusExpiresAt = time.Time{}
	seasonStatusMu.Unlock()
	defer func() {
		nhlBaseURL = origBase
		seasonStatusMu.Lock()
		seasonStatusCache = origCache
		seasonStatusFetchedAt = origFetched
		seasonStatusExpiresAt = origExp
		seasonStatusMu.Unlock()
	}()

	// 1. Carousel 404 is treated as valid empty carousel and IS cached
	st, err := fetchSeasonStatus()
	if err != nil {
		t.Fatalf("expected valid status on carousel 404, got err: %v", err)
	}
	if st.PlayoffsActive || st.BracketAvailable || st.SeasonID != currentSeasonID() {
		t.Fatalf("unexpected status on carousel 404: %+v", st)
	}
	if carouselCalls.Load() != 1 {
		t.Fatalf("expected 1 carousel call, got %d", carouselCalls.Load())
	}
	// Second call hits cache without calling carousel again
	st, err = fetchSeasonStatus()
	if err != nil {
		t.Fatalf("expected cached status, got err: %v", err)
	}
	if carouselCalls.Load() != 1 {
		t.Fatalf("expected cached 404 carousel result (1 call), got %d", carouselCalls.Load())
	}

	// 2. lastGood from a previous season is discarded even when upstream fails
	seasonStatusMu.Lock()
	seasonStatusCache = &SeasonStatus{SeasonID: "20242025", PlayoffsActive: false, BracketAvailable: true, CurrentRound: 4}
	seasonStatusFetchedAt = time.Now()
	seasonStatusExpiresAt = time.Now().Add(-time.Second)
	seasonStatusMu.Unlock()
	failSched.Store(true)
	carouselStatus.Store(http.StatusNotFound)

	st, err = fetchSeasonStatus()
	if err != nil {
		t.Fatalf("expected degraded status after discarding previous season cache, got err: %v", err)
	}
	if st.BracketAvailable || st.SeasonID != currentSeasonID() {
		t.Fatalf("expected previous season lastGood discarded, got %+v", st)
	}

	// 3. lastGood older than seasonStatusMaxStale is discarded instead of served indefinitely
	seasonStatusMu.Lock()
	seasonStatusCache = &SeasonStatus{SeasonID: currentSeasonID(), PlayoffsActive: true, BracketAvailable: true, CurrentRound: 2}
	seasonStatusFetchedAt = time.Now().Add(-seasonStatusMaxStale - time.Minute)
	seasonStatusExpiresAt = time.Now().Add(-time.Second)
	seasonStatusMu.Unlock()

	st, err = fetchSeasonStatus()
	if err != nil {
		t.Fatalf("expected degraded status after max-stale expiry, got err: %v", err)
	}
	if st.BracketAvailable {
		t.Fatalf("expected max-stale lastGood discarded, got %+v", st)
	}
}

func TestEyeWallClientAndCache(t *testing.T) {
	var linesHits, capHits, leagueHits, playerHits, notFoundHits, errHits atomic.Int32

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/nhl/teams/EDM/projected-lines":
			linesHits.Add(1)
			w.Write([]byte(`{"data":{"forwardLines":[]}}`))
		case "/nhl/teams/EDM/contracts":
			capHits.Add(1)
			w.Write([]byte(`{"data":{"contracts":[]}}`))
		case "/nhl/contracts/teams":
			leagueHits.Add(1)
			w.Write([]byte(`{"data":{"teams":[]}}`))
		case "/nhl/players/8478402/contracts":
			playerHits.Add(1)
			w.Write([]byte(`{"data":{"current":{"capHit":12500000}}}`))
		case "/nhl/players/9999999/contracts":
			notFoundHits.Add(1)
			http.NotFound(w, r)
		case "/nhl/teams/ERR/projected-lines":
			errHits.Add(1)
			http.Error(w, "boom", http.StatusInternalServerError)
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	origBase := eyewallBaseURL
	origCache := eyewallCache
	eyewallBaseURL = srv.URL
	eyewallCache = newTTLCache()
	defer func() {
		eyewallBaseURL = origBase
		eyewallCache = origCache
	}()

	// Lines: cached on second call
	if _, err := fetchTeamLines("EDM"); err != nil {
		t.Fatalf("fetchTeamLines 1 failed: %v", err)
	}
	if _, err := fetchTeamLines("EDM"); err != nil {
		t.Fatalf("fetchTeamLines 2 failed: %v", err)
	}
	if linesHits.Load() != 1 {
		t.Errorf("expected 1 lines hit, got %d", linesHits.Load())
	}

	// Team cap: cached on second call
	if _, err := fetchTeamCap("EDM"); err != nil {
		t.Fatalf("fetchTeamCap 1 failed: %v", err)
	}
	if _, err := fetchTeamCap("EDM"); err != nil {
		t.Fatalf("fetchTeamCap 2 failed: %v", err)
	}
	if capHits.Load() != 1 {
		t.Errorf("expected 1 cap hit, got %d", capHits.Load())
	}

	// League cap: cached on second call
	if _, err := fetchLeagueCap(); err != nil {
		t.Fatalf("fetchLeagueCap 1 failed: %v", err)
	}
	if _, err := fetchLeagueCap(); err != nil {
		t.Fatalf("fetchLeagueCap 2 failed: %v", err)
	}
	if leagueHits.Load() != 1 {
		t.Errorf("expected 1 league hit, got %d", leagueHits.Load())
	}

	// Player contract: cached on second call
	if _, err := fetchPlayerContract("8478402"); err != nil {
		t.Fatalf("fetchPlayerContract 1 failed: %v", err)
	}
	if _, err := fetchPlayerContract("8478402"); err != nil {
		t.Fatalf("fetchPlayerContract 2 failed: %v", err)
	}
	if playerHits.Load() != 1 {
		t.Errorf("expected 1 player hit, got %d", playerHits.Load())
	}

	// 404: returns errNotFound and caches 404
	if _, err := fetchPlayerContract("9999999"); !errors.Is(err, errNotFound) {
		t.Fatalf("expected errNotFound on first call, got %v", err)
	}
	if _, err := fetchPlayerContract("9999999"); !errors.Is(err, errNotFound) {
		t.Fatalf("expected errNotFound on second call, got %v", err)
	}
	if notFoundHits.Load() != 1 {
		t.Errorf("expected 1 404 hit (cached), got %d", notFoundHits.Load())
	}

	// 500: NOT cached
	if _, err := fetchTeamLines("ERR"); err == nil {
		t.Fatal("expected error for 500 response")
	}
	if _, err := fetchTeamLines("ERR"); err == nil {
		t.Fatal("expected error for second 500 response")
	}
	if errHits.Load() != 2 {
		t.Errorf("expected 2 error hits (not cached), got %d", errHits.Load())
	}
}

func TestHandlerValidation(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/team/{team}/lines", handleTeamLines)
	mux.HandleFunc("GET /api/team/{team}/cap", handleTeamCap)
	mux.HandleFunc("GET /api/player/{id}/contract", handlePlayerContract)
	mux.HandleFunc("GET /api/roster/{team}", handleRoster)
	mux.HandleFunc("GET /api/player/{id}", handlePlayer)
	mux.HandleFunc("GET /api/playoff-series/{letter}", handlePlayoffSeries)
	mux.HandleFunc("GET /api/playoff-leaders/skaters", handlePlayoffSkaterLeaders)
	mux.HandleFunc("GET /api/playoff-leaders/goalies", handlePlayoffGoalieLeaders)

	cases := []string{
		"/api/team/123/lines",
		"/api/team/TOOLONG/lines",
		"/api/team/A/cap",
		"/api/player/abc/contract",
		"/api/roster/bad!team",
		"/api/player/notanumber",
		"/api/playoff-series/..%2F..%2Fx",
		"/api/playoff-series/Z",
		"/api/playoff-series/AA",
		"/api/playoff-series/1",
		"/api/playoff-leaders/skaters",
		"/api/playoff-leaders/skaters?category=goals%26limit=9999",
		"/api/playoff-leaders/skaters?category=invalid",
		"/api/playoff-leaders/goalies",
		"/api/playoff-leaders/goalies?category=goals",
	}

	for _, path := range cases {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Errorf("GET %s returned %d, want %d", path, rec.Code, http.StatusBadRequest)
		}
	}

	// Direct check for literal ".." path value (ServeMux redirects unencoded /.. with 307)
	req := httptest.NewRequest(http.MethodGet, "/api/playoff-series/placeholder", nil)
	req.SetPathValue("letter", "..")
	rec := httptest.NewRecorder()
	handlePlayoffSeries(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Errorf("handlePlayoffSeries(..) returned %d, want %d", rec.Code, http.StatusBadRequest)
	}
}

func TestFetchTeamLinesEnrichesFaceoffs(t *testing.T) {
	var eyewallHits, pbpHits atomic.Int32
	var failPBP atomic.Bool

	eyewallSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		eyewallHits.Add(1)
		w.Write([]byte(`{"data":{"basisGameId":2026020636,"forwardLines":[{"rank":1,"players":[{"id":8483445,"name":"Cutter Gauthier","position":"L"},{"id":8481754,"name":"Nikita Nesterenko","position":"C"},{"id":8484153,"name":"Leo Carlsson","position":"C"}]}]}}`))
	}))
	defer eyewallSrv.Close()

	nhlSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/gamecenter/2026020636/play-by-play" {
			http.NotFound(w, r)
			return
		}
		pbpHits.Add(1)
		if failPBP.Load() {
			http.Error(w, "upstream error", http.StatusInternalServerError)
			return
		}
		w.Write([]byte(`{"plays":[
			{"typeDescKey":"faceoff","details":{"winningPlayerId":8484153,"losingPlayerId":8479318}},
			{"typeDescKey":"faceoff","details":{"winningPlayerId":8479318,"losingPlayerId":8484153}},
			{"typeDescKey":"faceoff","details":{"winningPlayerId":8484153,"losingPlayerId":8476925}},
			{"typeDescKey":"shot-on-goal","details":{"winningPlayerId":8481754,"losingPlayerId":8481754}}
		]}`))
	}))
	defer nhlSrv.Close()

	origEye := eyewallBaseURL
	origNHL := nhlBaseURL
	origCache := eyewallCache
	eyewallBaseURL = eyewallSrv.URL
	nhlBaseURL = nhlSrv.URL
	eyewallCache = newTTLCache()
	defer func() {
		eyewallBaseURL = origEye
		nhlBaseURL = origNHL
		eyewallCache = origCache
	}()

	raw1, err := fetchTeamLines("ANA")
	if err != nil {
		t.Fatalf("fetchTeamLines(ANA) failed: %v", err)
	}
	raw2, err := fetchTeamLines("ANA")
	if err != nil {
		t.Fatalf("second fetchTeamLines(ANA) failed: %v", err)
	}

	if eyewallHits.Load() != 1 {
		t.Errorf("expected 1 EyeWall hit (cached), got %d", eyewallHits.Load())
	}
	if pbpHits.Load() != 1 {
		t.Errorf("expected 1 NHL play-by-play hit (cached), got %d", pbpHits.Load())
	}

	var parsed struct {
		Data struct {
			ForwardLines []struct {
				Players []struct {
					ID            int `json:"id"`
					FaceoffsTaken int `json:"faceoffsTaken"`
				} `json:"players"`
			} `json:"forwardLines"`
		} `json:"data"`
	}
	if err := json.Unmarshal(raw1, &parsed); err != nil {
		t.Fatalf("unmarshal enriched lines failed: %v", err)
	}
	got := make(map[int]int)
	for _, p := range parsed.Data.ForwardLines[0].Players {
		got[p.ID] = p.FaceoffsTaken
	}
	if got[8484153] != 3 || got[8481754] != 0 || got[8483445] != 0 {
		t.Fatalf("unexpected faceoffsTaken map: %+v", got)
	}
	if string(raw1) != string(raw2) {
		t.Errorf("expected cached second response to match first")
	}

	// Graceful fallback when NHL play-by-play returns 500
	eyewallCache = newTTLCache()
	failPBP.Store(true)
	fallback, err := fetchTeamLines("ANA")
	if err != nil {
		t.Fatalf("expected graceful fallback on play-by-play 500, got err: %v", err)
	}
	if !json.Valid(fallback) {
		t.Fatal("expected valid JSON on fallback")
	}
	item, ok := eyewallCache.get("/nhl/teams/ANA/projected-lines")
	if !ok {
		t.Fatal("expected fallback lines response to be cached")
	}
	remaining := time.Until(item.expiresAt)
	if remaining <= 0 || remaining > eyewallFallbackTTL+time.Second {
		t.Fatalf("expected fallback cache TTL <= %v, got %v", eyewallFallbackTTL, remaining)
	}
}

func TestFetchTeamLinesSkipsPlayByPlayWhenUnambiguous(t *testing.T) {
	var pbpHits atomic.Int32

	eyewallSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"data":{"basisGameId":2026020636,"forwardLines":[{"rank":1,"players":[{"id":1,"name":"LW Player","position":"L"},{"id":2,"name":"C Player","position":"C"},{"id":3,"name":"RW Player","position":"R"}]}]}}`))
	}))
	defer eyewallSrv.Close()

	nhlSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		pbpHits.Add(1)
		w.Write([]byte(`{"plays":[]}`))
	}))
	defer nhlSrv.Close()

	origEye := eyewallBaseURL
	origNHL := nhlBaseURL
	origCache := eyewallCache
	eyewallBaseURL = eyewallSrv.URL
	nhlBaseURL = nhlSrv.URL
	eyewallCache = newTTLCache()
	defer func() {
		eyewallBaseURL = origEye
		nhlBaseURL = origNHL
		eyewallCache = origCache
	}()

	if _, err := fetchTeamLines("EDM"); err != nil {
		t.Fatalf("fetchTeamLines(EDM) failed: %v", err)
	}
	if pbpHits.Load() != 0 {
		t.Errorf("expected 0 NHL play-by-play hits for unambiguous line, got %d", pbpHits.Load())
	}
}
