package api

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"net/url"
	"strconv"
	"strings"
	"time"
)

type Post struct {
	ID          string   `json:"id"`
	Slug        string   `json:"slug"`
	Kind        string   `json:"kind"`
	Visibility  string   `json:"visibility"`
	Title       *string  `json:"title"`
	Summary     string   `json:"summary"`
	Tags        []string `json:"tags"`
	URL         *string  `json:"url"`
	UnlistedURL string   `json:"unlisted_url"`
	PublishedAt string   `json:"published_at"`
	CreatedAt   string   `json:"created_at"`
	UpdatedAt   string   `json:"updated_at"`
	Views       int      `json:"views,omitempty"`
}

type MediaRef struct {
	SHA256       string `json:"sha256"`
	OriginalPath string `json:"originalPath"`
	URL          string `json:"url"`
}

type PostDetail struct {
	Post
	Markdown  string     `json:"markdown,omitempty"`
	CustomCSS string     `json:"custom_css,omitempty"`
	Media     []MediaRef `json:"media,omitempty"`
}

type MediaFile struct {
	FieldName string
	Filename  string
	Data      []byte
}

type PublishOptions struct {
	Title      string
	Slug       string
	Tags       string
	Summary    string
	Date       string
	Visibility string
	Unlisted   *bool
	Page       *bool
	CSS        *string
}

type PostPatch struct {
	Slug       *string   `json:"slug,omitempty"`
	Visibility *string   `json:"visibility,omitempty"`
	Unlisted   *bool     `json:"unlisted,omitempty"`
	Title      *string   `json:"title,omitempty"`
	Summary    *string   `json:"summary,omitempty"`
	Tags       *[]string `json:"tags,omitempty"`
	Page       *bool     `json:"page,omitempty"`
	Date       *string   `json:"date,omitempty"`
	CustomCSS  *string   `json:"custom_css,omitempty"`
}

type NavItem struct {
	Label string `json:"label"`
	Href  string `json:"href"`
}

type Site struct {
	ID          string    `json:"id"`
	Handle      string    `json:"handle"`
	Title       string    `json:"title"`
	Description string    `json:"description"`
	Author      string    `json:"author"`
	Nav         []NavItem `json:"nav"`
	CustomCSS   string    `json:"custom_css"`
	UpdatedAt   string    `json:"updated_at"`
}

type SitePatch struct {
	Title       *string    `json:"title,omitempty"`
	Description *string    `json:"description,omitempty"`
	Author      *string    `json:"author,omitempty"`
	Nav         *[]NavItem `json:"nav,omitempty"`
	CustomCSS   *string    `json:"custom_css,omitempty"`
}

type APIToken struct {
	ID         string  `json:"id"`
	Name       string  `json:"name"`
	Prefix     string  `json:"prefix"`
	CreatedAt  string  `json:"created_at"`
	LastUsedAt *string `json:"last_used_at"`
	RevokedAt  *string `json:"revoked_at"`
}

type CreatedToken struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Prefix    string `json:"prefix"`
	Token     string `json:"token"`
	CreatedAt string `json:"created_at"`
}

type APIError struct {
	Status  int
	Code    string
	Message string
}

func (e *APIError) Error() string {
	if e.Code != "" {
		return fmt.Sprintf("HTTP %d (%s): %s", e.Status, e.Code, e.Message)
	}
	return fmt.Sprintf("HTTP %d: %s", e.Status, e.Message)
}

type Client struct {
	BaseURL string
	Token   string
	HTTP    *http.Client
}

func NewClient(baseURL, token string) *Client {
	return &Client{
		BaseURL: strings.TrimRight(baseURL, "/"),
		Token:   token,
		HTTP: &http.Client{
			Timeout: 30 * time.Second,
		},
	}
}

func (c *Client) do(method, path string, body io.Reader, contentType string, auth bool) ([]byte, int, error) {
	reqURL := c.BaseURL + path
	req, err := http.NewRequest(method, reqURL, body)
	if err != nil {
		return nil, 0, err
	}
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	if auth && c.Token != "" {
		req.Header.Set("Authorization", "Bearer "+c.Token)
	}

	resp, err := c.HTTP.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, resp.StatusCode, err
	}

	if resp.StatusCode >= 400 {
		apiErr := &APIError{Status: resp.StatusCode}
		var parsed struct {
			Error string `json:"error"`
			Code  string `json:"code"`
		}
		if json.Unmarshal(respBytes, &parsed) == nil && parsed.Error != "" {
			apiErr.Message = parsed.Error
			apiErr.Code = parsed.Code
		} else {
			apiErr.Message = strings.TrimSpace(string(respBytes))
			if apiErr.Message == "" {
				apiErr.Message = http.StatusText(resp.StatusCode)
			}
		}
		return nil, resp.StatusCode, apiErr
	}

	return respBytes, resp.StatusCode, nil
}

func (c *Client) Health() error {
	_, _, err := c.do(http.MethodGet, "/api/health", nil, "", false)
	return err
}

func (c *Client) ListPosts(visibility, kind string) ([]Post, error) {
	q := url.Values{}
	if visibility != "" {
		q.Set("visibility", visibility)
	}
	if kind != "" {
		q.Set("kind", kind)
	}
	path := "/api/posts"
	if encoded := q.Encode(); encoded != "" {
		path += "?" + encoded
	}

	raw, _, err := c.do(http.MethodGet, path, nil, "", true)
	if err != nil {
		return nil, err
	}
	var out struct {
		Posts []Post `json:"posts"`
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, err
	}
	return out.Posts, nil
}

func (c *Client) GetPost(idOrSlug string) (*PostDetail, error) {
	path := "/api/posts/" + url.PathEscape(idOrSlug)
	raw, _, err := c.do(http.MethodGet, path, nil, "", true)
	if err != nil {
		return nil, err
	}
	var out PostDetail
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func (c *Client) CreatePost(markdown string, opts PublishOptions, media []MediaFile) (*PostDetail, error) {
	return c.publish(http.MethodPost, "/api/posts", markdown, opts, media)
}

func (c *Client) UpdatePost(idOrSlug, markdown string, opts PublishOptions, media []MediaFile) (*PostDetail, error) {
	return c.publish(http.MethodPut, "/api/posts/"+url.PathEscape(idOrSlug), markdown, opts, media)
}

func (c *Client) publish(method, basePath, markdown string, opts PublishOptions, media []MediaFile) (*PostDetail, error) {
	if len(media) == 0 && opts.CSS == nil {
		q := url.Values{}
		if opts.Title != "" {
			q.Set("title", opts.Title)
		}
		if opts.Slug != "" {
			q.Set("slug", opts.Slug)
		}
		if opts.Tags != "" {
			q.Set("tags", opts.Tags)
		}
		if opts.Summary != "" {
			q.Set("summary", opts.Summary)
		}
		if opts.Date != "" {
			q.Set("date", opts.Date)
		}
		if opts.Visibility != "" {
			q.Set("visibility", opts.Visibility)
		}
		if opts.Unlisted != nil {
			q.Set("unlisted", strconv.FormatBool(*opts.Unlisted))
		}
		if opts.Page != nil {
			q.Set("page", strconv.FormatBool(*opts.Page))
		}
		path := basePath
		if encoded := q.Encode(); encoded != "" {
			path += "?" + encoded
		}
		raw, _, err := c.do(method, path, strings.NewReader(markdown), "text/markdown; charset=utf-8", true)
		if err != nil {
			return nil, err
		}
		var out PostDetail
		if err := json.Unmarshal(raw, &out); err != nil {
			return nil, err
		}
		return &out, nil
	}

	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)

	if err := mw.WriteField("markdown", markdown); err != nil {
		return nil, err
	}
	writeOptionalField := func(k, v string) error {
		if v == "" {
			return nil
		}
		return mw.WriteField(k, v)
	}
	for _, kv := range [][2]string{
		{"title", opts.Title},
		{"slug", opts.Slug},
		{"tags", opts.Tags},
		{"summary", opts.Summary},
		{"date", opts.Date},
		{"visibility", opts.Visibility},
	} {
		if err := writeOptionalField(kv[0], kv[1]); err != nil {
			return nil, err
		}
	}
	if opts.Unlisted != nil {
		if err := mw.WriteField("unlisted", strconv.FormatBool(*opts.Unlisted)); err != nil {
			return nil, err
		}
	}
	if opts.Page != nil {
		if err := mw.WriteField("page", strconv.FormatBool(*opts.Page)); err != nil {
			return nil, err
		}
	}
	if opts.CSS != nil {
		if err := mw.WriteField("css", *opts.CSS); err != nil {
			return nil, err
		}
	}

	for _, mf := range media {
		fieldName := mf.FieldName
		if fieldName == "" {
			fieldName = mf.Filename
		}
		filename := mf.Filename
		if filename == "" {
			filename = fieldName
		}

		h := make(textproto.MIMEHeader)
		h.Set("Content-Disposition", fmt.Sprintf(`form-data; name="%s"; filename="%s"`, escapeQuotes(fieldName), escapeQuotes(filename)))
		h.Set("Content-Type", detectMediaContentType(filename, mf.Data))
		part, err := mw.CreatePart(h)
		if err != nil {
			return nil, err
		}
		if _, err := part.Write(mf.Data); err != nil {
			return nil, err
		}
	}

	if err := mw.Close(); err != nil {
		return nil, err
	}

	raw, _, err := c.do(method, basePath, &buf, mw.FormDataContentType(), true)
	if err != nil {
		return nil, err
	}
	var out PostDetail
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func escapeQuotes(s string) string {
	return strings.NewReplacer(`\`, `\\`, `"`, `\"`).Replace(s)
}

func detectMediaContentType(filename string, data []byte) string {
	lower := strings.ToLower(filename)
	switch {
	case strings.HasSuffix(lower, ".svg"):
		return "image/svg+xml"
	case strings.HasSuffix(lower, ".webp"):
		return "image/webp"
	case strings.HasSuffix(lower, ".png"):
		return "image/png"
	case strings.HasSuffix(lower, ".jpg"), strings.HasSuffix(lower, ".jpeg"):
		return "image/jpeg"
	case strings.HasSuffix(lower, ".gif"):
		return "image/gif"
	case strings.HasSuffix(lower, ".avif"):
		return "image/avif"
	case strings.HasSuffix(lower, ".mp3"):
		return "audio/mpeg"
	case strings.HasSuffix(lower, ".ogg"):
		return "audio/ogg"
	case strings.HasSuffix(lower, ".m4a"):
		return "audio/mp4"
	case strings.HasSuffix(lower, ".wav"):
		return "audio/wav"
	case strings.HasSuffix(lower, ".webm"):
		return "video/webm"
	case strings.HasSuffix(lower, ".mp4"):
		return "video/mp4"
	default:
		return http.DetectContentType(data)
	}
}

func (c *Client) PatchPost(idOrSlug string, patch PostPatch) (*PostDetail, error) {
	payload, err := json.Marshal(patch)
	if err != nil {
		return nil, err
	}
	raw, _, err := c.do(
		http.MethodPatch,
		"/api/posts/"+url.PathEscape(idOrSlug),
		bytes.NewReader(payload),
		"application/json",
		true,
	)
	if err != nil {
		return nil, err
	}
	var out PostDetail
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func (c *Client) DeletePost(idOrSlug string) error {
	_, _, err := c.do(http.MethodDelete, "/api/posts/"+url.PathEscape(idOrSlug), nil, "", true)
	return err
}

func (c *Client) GetPostCSS(idOrSlug string) (string, error) {
	raw, _, err := c.do(http.MethodGet, "/api/posts/"+url.PathEscape(idOrSlug)+"/css", nil, "", true)
	if err != nil {
		return "", err
	}
	return string(raw), nil
}

func (c *Client) PutPostCSS(idOrSlug, css string) error {
	_, _, err := c.do(
		http.MethodPut,
		"/api/posts/"+url.PathEscape(idOrSlug)+"/css",
		strings.NewReader(css),
		"text/css; charset=utf-8",
		true,
	)
	return err
}

func (c *Client) DeletePostCSS(idOrSlug string) error {
	_, _, err := c.do(http.MethodDelete, "/api/posts/"+url.PathEscape(idOrSlug)+"/css", nil, "", true)
	return err
}

func (c *Client) GetSite() (*Site, error) {
	raw, _, err := c.do(http.MethodGet, "/api/site", nil, "", true)
	if err != nil {
		return nil, err
	}
	var out Site
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func (c *Client) PatchSite(patch SitePatch) (*Site, error) {
	payload, err := json.Marshal(patch)
	if err != nil {
		return nil, err
	}
	raw, _, err := c.do(http.MethodPatch, "/api/site", bytes.NewReader(payload), "application/json", true)
	if err != nil {
		return nil, err
	}
	var out Site
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func (c *Client) GetSiteCSS() (string, error) {
	raw, _, err := c.do(http.MethodGet, "/api/site/css", nil, "", true)
	if err != nil {
		return "", err
	}
	return string(raw), nil
}

func (c *Client) PutSiteCSS(css string) error {
	_, _, err := c.do(http.MethodPut, "/api/site/css", strings.NewReader(css), "text/css; charset=utf-8", true)
	return err
}

func (c *Client) DeleteSiteCSS() error {
	_, _, err := c.do(http.MethodDelete, "/api/site/css", nil, "", true)
	return err
}

func (c *Client) ListTokens() ([]APIToken, error) {
	raw, _, err := c.do(http.MethodGet, "/api/tokens", nil, "", true)
	if err != nil {
		return nil, err
	}
	var out struct {
		Tokens []APIToken `json:"tokens"`
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, err
	}
	return out.Tokens, nil
}

func (c *Client) CreateToken(name string) (*CreatedToken, error) {
	payload, err := json.Marshal(map[string]string{"name": name})
	if err != nil {
		return nil, err
	}
	raw, _, err := c.do(http.MethodPost, "/api/tokens", bytes.NewReader(payload), "application/json", true)
	if err != nil {
		return nil, err
	}
	var out CreatedToken
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func (c *Client) RevokeToken(id string) error {
	_, _, err := c.do(http.MethodDelete, "/api/tokens/"+url.PathEscape(id), nil, "", true)
	return err
}
