package api

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestClientEndpoints(t *testing.T) {
	var lastAuth string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		lastAuth = r.Header.Get("Authorization")
		w.Header().Set("Content-Type", "application/json")

		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/api/posts":
			ct := r.Header.Get("Content-Type")
			if strings.HasPrefix(ct, "text/markdown") {
				raw, _ := io.ReadAll(r.Body)
				if string(raw) != "# Raw" {
					t.Fatalf("unexpected markdown body: %q", string(raw))
				}
				if r.URL.Query().Get("unlisted") != "true" {
					t.Fatalf("expected unlisted=true query, got %s", r.URL.RawQuery)
				}
				w.WriteHeader(http.StatusCreated)
				_, _ = w.Write([]byte(`{"id":"post_1","slug":"raw","kind":"article","visibility":"unlisted","unlisted_url":"http://x/u/abc"}`))
				return
			}

			if strings.HasPrefix(ct, "multipart/form-data") {
				if err := r.ParseMultipartForm(10 << 20); err != nil {
					t.Fatalf("ParseMultipartForm: %v", err)
				}
				if r.FormValue("markdown") != "# Multi" {
					t.Fatalf("unexpected multipart markdown: %q", r.FormValue("markdown"))
				}
				if r.FormValue("css") != "body{color:red}" {
					t.Fatalf("unexpected multipart css: %q", r.FormValue("css"))
				}
				f, _, err := r.FormFile("assets/pic.png")
				if err != nil {
					t.Fatalf("expected assets/pic.png form file: %v", err)
				}
				f.Close()
				w.WriteHeader(http.StatusCreated)
				_, _ = w.Write([]byte(`{"id":"post_2","slug":"multi","kind":"article","visibility":"published","url":"http://x/multi","unlisted_url":"http://x/u/def"}`))
				return
			}

		case r.Method == http.MethodPatch && r.URL.Path == "/api/posts/raw":
			var body map[string]any
			_ = json.NewDecoder(r.Body).Decode(&body)
			if body["visibility"] != "published" {
				t.Fatalf("expected visibility published, got %+v", body)
			}
			_, _ = w.Write([]byte(`{"id":"post_1","slug":"raw","kind":"article","visibility":"published","url":"http://x/raw","unlisted_url":"http://x/u/abc"}`))
			return

		case r.Method == http.MethodPut && r.URL.Path == "/api/posts/raw/css":
			raw, _ := io.ReadAll(r.Body)
			if string(raw) != "h1 { color: blue; }" {
				t.Fatalf("unexpected css body: %q", string(raw))
			}
			_, _ = w.Write([]byte(`{"id":"post_1","slug":"raw","custom_css":"h1 { color: blue; }"}`))
			return

		case r.Method == http.MethodGet && r.URL.Path == "/api/posts/raw/css":
			w.Header().Set("Content-Type", "text/css; charset=utf-8")
			_, _ = w.Write([]byte("h1 { color: blue; }"))
			return

		case r.Method == http.MethodPut && r.URL.Path == "/api/site/css":
			_, _ = w.Write([]byte(`{"custom_css":":root{}"}`))
			return

		case r.Method == http.MethodPost && r.URL.Path == "/api/tokens":
			w.WriteHeader(http.StatusCreated)
			_, _ = w.Write([]byte(`{"id":"tok_1","name":"cli","prefix":"mb_123","token":"mb_123456","created_at":"2026-12-06T00:00:00Z"}`))
			return

		case r.Method == http.MethodDelete && r.URL.Path == "/api/posts/missing":
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte(`{"error":"Post not found","code":"not_found"}`))
			return
		}

		w.WriteHeader(http.StatusNotFound)
	}))
	defer srv.Close()

	client := NewClient(srv.URL, "secret-tok")

	unlisted := true
	createdRaw, err := client.CreatePost("# Raw", PublishOptions{Unlisted: &unlisted}, nil)
	if err != nil {
		t.Fatalf("CreatePost raw failed: %v", err)
	}
	if lastAuth != "Bearer secret-tok" || createdRaw.Visibility != "unlisted" {
		t.Fatalf("unexpected auth/result: %q %+v", lastAuth, createdRaw)
	}

	css := "body{color:red}"
	createdMulti, err := client.CreatePost("# Multi", PublishOptions{CSS: &css}, []MediaFile{
		{FieldName: "assets/pic.png", Filename: "pic.png", Data: []byte("png")},
	})
	if err != nil {
		t.Fatalf("CreatePost multipart failed: %v", err)
	}
	if createdMulti.Slug != "multi" {
		t.Fatalf("unexpected slug: %q", createdMulti.Slug)
	}

	pub := "published"
	patched, err := client.PatchPost("raw", PostPatch{Visibility: &pub})
	if err != nil || patched.Visibility != "published" {
		t.Fatalf("PatchPost failed: %v %+v", err, patched)
	}

	if err := client.PutPostCSS("raw", "h1 { color: blue; }"); err != nil {
		t.Fatalf("PutPostCSS failed: %v", err)
	}
	gotCSS, err := client.GetPostCSS("raw")
	if err != nil || gotCSS != "h1 { color: blue; }" {
		t.Fatalf("GetPostCSS failed: %v %q", err, gotCSS)
	}

	if err := client.PutSiteCSS(":root{}"); err != nil {
		t.Fatalf("PutSiteCSS failed: %v", err)
	}

	tok, err := client.CreateToken("cli")
	if err != nil || tok.Token != "mb_123456" {
		t.Fatalf("CreateToken failed: %v %+v", err, tok)
	}

	err = client.DeletePost("missing")
	apiErr, ok := err.(*APIError)
	if !ok || apiErr.Status != 404 || apiErr.Code != "not_found" {
		t.Fatalf("expected 404 APIError, got %T %v", err, err)
	}
}
