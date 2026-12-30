package main

import (
	"embed"
	"fmt"
	"io/fs"
	"log"
	"net/http"
	"os"
)

//go:embed templates/*
var templateFS embed.FS

//go:embed static/*
var staticFS embed.FS

func main() {
	mux := http.NewServeMux()

	// Serve the single-page app
	mux.HandleFunc("GET /", handleIndex(templateFS))

	// API proxy routes
	mux.HandleFunc("GET /api/season-status", handleSeasonStatus)
	mux.HandleFunc("GET /api/standings", handleStandings)
	mux.HandleFunc("GET /api/roster/{team}", handleRoster)
	mux.HandleFunc("GET /api/team/{team}/lines", handleTeamLines)
	mux.HandleFunc("GET /api/team/{team}/cap", handleTeamCap)
	mux.HandleFunc("GET /api/cap/teams", handleLeagueCap)
	mux.HandleFunc("GET /api/player/{id}", handlePlayer)
	mux.HandleFunc("GET /api/player/{id}/contract", handlePlayerContract)
	mux.HandleFunc("GET /api/playoff-bracket", handlePlayoffBracket)
	mux.HandleFunc("GET /api/playoff-carousel", handlePlayoffCarousel)
	mux.HandleFunc("GET /api/playoff-series/{letter}", handlePlayoffSeries)
	mux.HandleFunc("GET /api/game/{id}", handleGame)
	mux.HandleFunc("GET /api/playoff-leaders/skaters", handlePlayoffSkaterLeaders)
	mux.HandleFunc("GET /api/playoff-leaders/goalies", handlePlayoffGoalieLeaders)

	// Static files (CSS, JS)
	staticSub, _ := fs.Sub(staticFS, "static")
	mux.Handle("GET /static/", http.StripPrefix("/static/", http.FileServerFS(staticSub)))

	port := os.Getenv("PORT")
	if port == "" {
		port = "8083"
	}
	addr := ":" + port
	fmt.Printf("NHL Stats server running at http://localhost%s\n", addr)
	log.Fatal(http.ListenAndServe(addr, mux))
}
