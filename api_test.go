package main

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
)

func TestDetermineSeasonStatus(t *testing.T) {
	tests := []struct {
		name     string
		sched    *ScheduleNowResponse
		carousel *CarouselResponse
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
			want: SeasonStatus{
				SeasonID:         "20262027",
				PlayoffsActive:   false,
				BracketAvailable: false,
				CurrentRound:     0,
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
			want: SeasonStatus{
				SeasonID:         currentSeasonID(),
				PlayoffsActive:   false,
				BracketAvailable: false,
				CurrentRound:     0,
			},
		},
		{
			name: "active playoffs via schedule",
			sched: &ScheduleNowResponse{
				GameWeek: []ScheduleDay{
					{Date: "2027-04-20", Games: []ScheduleGame{{ID: 3, GameType: 3, GameState: "FUT"}}},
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
			got := determineSeasonStatus(tc.sched, tc.carousel)
			if got != tc.want {
				t.Errorf("determineSeasonStatus() = %+v, want %+v", got, tc.want)
			}
		})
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

	cases := []string{
		"/api/team/123/lines",
		"/api/team/TOOLONG/lines",
		"/api/team/A/cap",
		"/api/player/abc/contract",
		"/api/roster/bad!team",
		"/api/player/notanumber",
	}

	for _, path := range cases {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Errorf("GET %s returned %d, want %d", path, rec.Code, http.StatusBadRequest)
		}
	}
}
