package main

import (
	"fmt"
	"log"
	"net/http"
	"os"

	"antigravity-monitor/internal/server"
)

func main() {
	port := os.Getenv("MONITOR_PORT")
	if port == "" {
		port = "8765"
	}
	lsAddr := os.Getenv("ANTIGRAVITY_LS_ADDRESS")
	csrfToken := os.Getenv("ANTIGRAVITY_CSRF_TOKEN")

	addr := "127.0.0.1:" + port
	fmt.Printf("Antigravity Monitor (Go) running at http://%s\n", addr)
	if err := http.ListenAndServe(addr, server.NewMux(lsAddr, csrfToken)); err != nil {
		log.Fatal(err)
	}
}
