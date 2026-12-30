package main

import (
	"encoding/json"
	"errors"
	"html/template"
	"io/fs"
	"net/http"
	"strconv"
	"strings"
)

func handleIndex(tmplFS fs.FS) http.HandlerFunc {
	tmpl := template.Must(template.ParseFS(tmplFS, "templates/index.html"))
	return func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		tmpl.Execute(w, nil)
	}
}

func handleStandings(w http.ResponseWriter, r *http.Request) {
	data, err := fetchStandings()
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	writeJSON(w, data)
}

func handleRoster(w http.ResponseWriter, r *http.Request) {
	team := strings.ToUpper(r.PathValue("team"))
	if !isValidTeamAbbrev(team) {
		http.Error(w, "valid team abbreviation required", http.StatusBadRequest)
		return
	}
	data, err := fetchRoster(team)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	writeJSON(w, data)
}

func handlePlayer(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !isValidNumericID(id) {
		http.Error(w, "valid player ID required", http.StatusBadRequest)
		return
	}
	data, err := fetchPlayer(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	writeJSON(w, data)
}

func handleSeasonStatus(w http.ResponseWriter, r *http.Request) {
	data, err := fetchSeasonStatus()
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	writeJSON(w, data)
}

func handleTeamLines(w http.ResponseWriter, r *http.Request) {
	team := strings.ToUpper(r.PathValue("team"))
	if !isValidTeamAbbrev(team) {
		http.Error(w, "valid team abbreviation required", http.StatusBadRequest)
		return
	}
	raw, err := fetchTeamLines(team)
	if err != nil {
		if errors.Is(err, errNotFound) {
			http.Error(w, "lines not found", http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	writeRawJSON(w, raw)
}

func handleTeamCap(w http.ResponseWriter, r *http.Request) {
	team := strings.ToUpper(r.PathValue("team"))
	if !isValidTeamAbbrev(team) {
		http.Error(w, "valid team abbreviation required", http.StatusBadRequest)
		return
	}
	raw, err := fetchTeamCap(team)
	if err != nil {
		if errors.Is(err, errNotFound) {
			http.Error(w, "team cap not found", http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	writeRawJSON(w, raw)
}

func handleLeagueCap(w http.ResponseWriter, r *http.Request) {
	raw, err := fetchLeagueCap()
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	writeRawJSON(w, raw)
}

func handlePlayerContract(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !isValidNumericID(id) {
		http.Error(w, "valid player ID required", http.StatusBadRequest)
		return
	}
	raw, err := fetchPlayerContract(id)
	if err != nil {
		if errors.Is(err, errNotFound) {
			http.Error(w, "player contract not found", http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	writeRawJSON(w, raw)
}

func handlePlayoffBracket(w http.ResponseWriter, r *http.Request) {
	data, err := fetchPlayoffBracket()
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	writeJSON(w, data)
}

func handlePlayoffCarousel(w http.ResponseWriter, r *http.Request) {
	data, err := fetchPlayoffCarousel()
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	writeJSON(w, data)
}

var allowedSkaterLeaderCategories = map[string]bool{
	"goals":          true,
	"assists":        true,
	"points":         true,
	"plusMinus":      true,
	"penaltyMins":    true,
	"goalsPp":        true,
	"goalsSh":        true,
	"toi":            true,
	"faceoffLeaders": true,
}

var allowedGoalieLeaderCategories = map[string]bool{
	"wins":                true,
	"shutouts":            true,
	"savePctg":            true,
	"goalsAgainstAverage": true,
}

func handlePlayoffSeries(w http.ResponseWriter, r *http.Request) {
	letter := strings.ToUpper(r.PathValue("letter"))
	if !isValidSeriesLetter(letter) {
		http.Error(w, "valid series letter (A-O) required", http.StatusBadRequest)
		return
	}
	data, err := fetchPlayoffSeries(letter)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	writeJSON(w, data)
}

func handleGame(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !isValidNumericID(id) {
		http.Error(w, "valid game ID required", http.StatusBadRequest)
		return
	}
	data, err := fetchGameLanding(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	writeJSON(w, data)
}

func handlePlayoffSkaterLeaders(w http.ResponseWriter, r *http.Request) {
	category := r.URL.Query().Get("category")
	if !allowedSkaterLeaderCategories[category] {
		http.Error(w, "valid skater category required", http.StatusBadRequest)
		return
	}
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 {
		limit = 10
	} else if limit > 100 {
		limit = 100
	}
	data, err := fetchPlayoffSkaterLeaders(category, limit)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	writeJSON(w, data)
}

func handlePlayoffGoalieLeaders(w http.ResponseWriter, r *http.Request) {
	category := r.URL.Query().Get("category")
	if !allowedGoalieLeaderCategories[category] {
		http.Error(w, "valid goalie category required", http.StatusBadRequest)
		return
	}
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 {
		limit = 10
	} else if limit > 100 {
		limit = 100
	}
	data, err := fetchPlayoffGoalieLeaders(category, limit)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	writeJSON(w, data)
}

func writeJSON(w http.ResponseWriter, data any) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(data)
}

func writeRawJSON(w http.ResponseWriter, raw json.RawMessage) {
	w.Header().Set("Content-Type", "application/json")
	w.Write(raw)
}
