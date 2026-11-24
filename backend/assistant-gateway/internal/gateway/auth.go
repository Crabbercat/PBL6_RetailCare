package gateway

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"math"
	"strconv"
	"strings"
)

// UserRole is the assistant role of a caller.
type UserRole string

const (
	Technician UserRole = "TECHNICIAN"
	Customer   UserRole = "CUSTOMER"
)

// Roles lists every assistant role.
var Roles = []UserRole{Technician, Customer}

// RoleByRoleID maps role_id to the assistant role (detailed-spec P2). Must match the table in
// frontend/assistant-web/src/modules/assistant/core/roles.ts. Seed data: 1 ADMIN, 2 MANAGER, 3 STAFF, 4 CUSTOMER.
// There is no TECHNICIAN role, so every staff-side role gets the Technician toolset (open question 2 in the spec).
var RoleByRoleID = map[int]UserRole{1: Technician, 2: Technician, 3: Technician, 4: Customer}

// AccessClaims are the identity fields the Gateway trusts from a token.
type AccessClaims struct {
	UserID int
	RoleID int
}

func decodeSegment(segment string, into any) error {
	raw, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(segment, "="))
	if err != nil {
		return err
	}
	return json.Unmarshal(raw, into)
}

// integer reads a JSON number or a numeric string as an integer, like Number(...) + Number.isInteger in the TS version.
func integer(value any) (int, bool) {
	switch v := value.(type) {
	case float64:
		if v == math.Trunc(v) && !math.IsInf(v, 0) {
			return int(v), true
		}
	case string:
		if n, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil && n == math.Trunc(n) && strings.TrimSpace(v) != "" {
			return int(n), true
		}
	}
	return 0, false
}

// VerifyAccessToken verifies an HS256 access token issued by Identity Service (same secret as the API Gateway, see
// JwtTokenVerifier.java). Returns false for anything invalid.
func VerifyAccessToken(token, secret string, nowSeconds float64) (AccessClaims, bool) {
	pieces := strings.Split(token, ".")
	if len(pieces) != 3 {
		return AccessClaims{}, false
	}
	var head struct {
		Alg any `json:"alg"`
	}
	if decodeSegment(pieces[0], &head) != nil || head.Alg != "HS256" {
		return AccessClaims{}, false
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(pieces[0] + "." + pieces[1]))
	actual, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(pieces[2], "="))
	if err != nil || !hmac.Equal(actual, mac.Sum(nil)) {
		return AccessClaims{}, false
	}
	var claims struct {
		Sub    any `json:"sub"`
		RoleID any `json:"role_id"`
		Type   any `json:"type"`
		Exp    any `json:"exp"`
	}
	if decodeSegment(pieces[1], &claims) != nil || claims.Type != "access" {
		return AccessClaims{}, false
	}
	exp, isNumber := claims.Exp.(float64)
	if !isNumber || exp <= nowSeconds {
		return AccessClaims{}, false
	}
	userID, okUser := integer(claims.Sub)
	roleID, okRole := integer(claims.RoleID)
	if !okUser || !okRole {
		return AccessClaims{}, false
	}
	return AccessClaims{UserID: userID, RoleID: roleID}, true
}
