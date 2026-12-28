// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package officeguard

import "testing"

func TestIsEnvFile(t *testing.T) {
	for name, want := range map[string]bool{
		".env": true, "api/.env.local": true, `api\.env`: true, "prod.env": true, ".envrc": true, ".env.eu-1": true,
		".env.example": false, ".env-example": false, ".env.local.example": false, "example.env": false, ".env.sample": false,
		"env.ts": false, "environment.env.ts": false, ".environment": false,
	} {
		if got := IsEnvFile(name); got != want {
			t.Errorf("IsEnvFile(%q) = %v", name, got)
		}
	}
}

func TestCheckCommand(t *testing.T) {
	for command, want := range map[string]string{
		"cat .env": EnvReason, "cat ./api/.env.local | head": EnvReason, "node --env-file=.env app.js": EnvReason, "source .env && npm start": EnvReason,
		"cat .env*": EnvReason, `Get-Content "C:\x\.env"`: EnvReason, "cp .env.example .env": EnvReason, "cat <.env": EnvReason,
		"cat .env.example": "", "cat .env-example": "", "grep -rn process.env src": "", "cat src/env.ts": "", "npm test": "",
		"git push": PublishReason, "git -C . push origin main": PublishReason, "cd x && git -c a=b push": PublishReason, "/usr/bin/git push": PublishReason,
		`sh -c "git push"`: PublishReason, "npm publish": PublishReason, "gh pr create --fill": PublishReason,
		"git stash push": "", "git log --grep push": "", "git diff && echo push": "", "git status": "",
	} {
		if got := CheckCommand(command); got != want {
			t.Errorf("CheckCommand(%q) = %q", command, got)
		}
	}
}
