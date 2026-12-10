// +build small

// Copyright 2018 The WPT Dashboard Project. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

package webapp

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"go.uber.org/mock/gomock"
	"github.com/stretchr/testify/assert"

	"github.com/web-platform-tests/wpt.fyi/shared"
	"github.com/web-platform-tests/wpt.fyi/shared/sharedtest"
)

func TestCheckAdmin_not_logged_in(t *testing.T) {
	resp := httptest.NewRecorder()
	assert.False(t, checkAdmin(nil, shared.NewNilLogger(), resp))
	assert.Equal(t, http.StatusUnauthorized, resp.Code)
}

func TestCheckAdmin_not_admin(t *testing.T) {
	mockCtrl := gomock.NewController(t)
	defer mockCtrl.Finish()

	mockACL := sharedtest.NewMockGitHubAccessControl(mockCtrl)
	mockACL.EXPECT().IsValidAdmin().Return(false, nil)

	resp := httptest.NewRecorder()
	assert.False(t, checkAdmin(mockACL, shared.NewNilLogger(), resp))
	assert.Equal(t, http.StatusForbidden, resp.Code)
}

func TestCheckAdmin_error(t *testing.T) {
	mockCtrl := gomock.NewController(t)
	defer mockCtrl.Finish()

	mockACL := sharedtest.NewMockGitHubAccessControl(mockCtrl)
	mockACL.EXPECT().IsValidAdmin().Return(true, errors.New("error"))

	resp := httptest.NewRecorder()
	assert.False(t, checkAdmin(mockACL, shared.NewNilLogger(), resp))
	assert.Equal(t, http.StatusInternalServerError, resp.Code)
}

func TestCheckAdmin_admin(t *testing.T) {
	mockCtrl := gomock.NewController(t)
	defer mockCtrl.Finish()

	mockACL := sharedtest.NewMockGitHubAccessControl(mockCtrl)
	mockACL.EXPECT().IsValidAdmin().Return(true, nil)

	resp := httptest.NewRecorder()
	assert.True(t, checkAdmin(mockACL, shared.NewNilLogger(), resp))
	assert.Equal(t, http.StatusOK, resp.Code)
}

func TestShowAdminUploadForm(t *testing.T) {
	mockCtrl := gomock.NewController(t)
	defer mockCtrl.Finish()

	mockACL := sharedtest.NewMockGitHubAccessControl(mockCtrl)
	mockACL.EXPECT().IsValidAdmin().Return(true, nil)
	mockAE := sharedtest.NewMockAppEngineAPI(mockCtrl)
	mockAE.EXPECT().GetVersionedHostname().Return("staging.wpt.fyi")

	resp := httptest.NewRecorder()
	showAdminUploadForm(mockAE, mockACL, shared.NewNilLogger(), resp)
	assert.Equal(t, http.StatusOK, resp.Code)
	body := resp.Body.String()

	// Both forms post to the receiver, the file form as multipart.
	assert.Equal(t, 2, strings.Count(body, `<form method="POST" action="/api/results/upload"`))
	assert.Contains(t, body, `enctype="multipart/form-data"`)
	assert.Equal(t, 2, strings.Count(body,
		`<input type="hidden" name="callback_url" value="https://staging.wpt.fyi/api/results/create">`))
	// The fields that the receiver reads (api/receiver/receive_results.go).
	for _, name := range []string{"user", "labels", "revision", "browser_name", "browser_version", "os_name", "os_version"} {
		assert.Equal(t, 2, strings.Count(body, `name="`+name+`"`), name)
	}
	for _, name := range []string{"result_file", "screenshot_file", "result_url", "screenshot_url"} {
		assert.Equal(t, 1, strings.Count(body, `name="`+name+`"`), name)
	}
	assert.Equal(t, 2, strings.Count(body, `<button type="submit">`))
	// The page is plain HTML and CSS, without Polymer elements or scripts.
	assert.NotContains(t, body, "<paper-")
	assert.NotContains(t, body, "<iron-")
	assert.NotContains(t, body, "<script")
	assert.NotContains(t, body, "/node_modules/")
}
