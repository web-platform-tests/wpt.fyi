// Copyright 2026 The WPT Dashboard Project. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

package api //nolint:revive

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/web-platform-tests/wpt.fyi/shared"
)

// FeatureInteropHandler is an http.Handler for the /api/interop-features endpoint.
type FeatureInteropHandler struct {
	fetcher shared.FetchFeatureInterop
}

// apiFeatureInteropHandler fetches per-web-feature interop scores based on the URL params.
func apiFeatureInteropHandler(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	// Serve cached with 60-minute expiry. Delegate to FeatureInteropHandler on cache miss.
	shared.NewCachingHandler(
		ctx,
		FeatureInteropHandler{shared.NewFetchFeatureInterop()},
		shared.NewGZReadWritable(shared.NewRedisReadWritable(ctx, 60*time.Minute)),
		shared.AlwaysCachable,
		shared.URLAsCacheKey,
		shared.CacheStatusOK).ServeHTTP(w, r)
}

func (h FeatureInteropHandler) loadData(
	ctx context.Context,
	isExperimental bool,
	scope, metric string,
) (shared.FeatureInteropData, int, error) {
	var zero shared.FeatureInteropData
	if scope != "" {
		trendline, err := h.fetcher.FetchTrack(ctx, isExperimental, scope, metric)
		if errors.Is(err, shared.ErrInvalidFeatureInteropParams) {
			return zero, http.StatusBadRequest, err
		}
		if err != nil {
			return zero, http.StatusInternalServerError, err
		}

		return shared.ExtractFeatureInteropData(trendline, nil), http.StatusOK, nil
	}

	// Two fetches, as the breakdown is published per date and the trendline is
	// what says which date is newest.
	trendline, breakdown, err := h.fetcher.Fetch(ctx, isExperimental)
	if err != nil {
		return zero, http.StatusInternalServerError, err
	}

	return shared.ExtractFeatureInteropData(trendline, breakdown), http.StatusOK, nil
}

func (h FeatureInteropHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	q := r.URL.Query()

	isExperimental := false
	val, _ := shared.ParseBooleanParam(q, "experimental")
	if val != nil {
		isExperimental = *val
	}

	data, status, err := h.loadData(ctx, isExperimental, q.Get("scope"), q.Get("metric"))
	if err != nil {
		http.Error(w, err.Error(), status)

		return
	}

	marshalled, err := json.Marshal(data)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)

		return
	}

	if _, err := w.Write(marshalled); err != nil {
		shared.GetLogger(ctx).Warningf("Failed to write data: %s", err.Error())
	}
}
