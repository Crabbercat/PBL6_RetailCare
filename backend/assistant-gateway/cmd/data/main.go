// Command data runs data tasks on the interaction log (detailed-spec 7):
//
//	data export [--out FILE] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--all]
//	data delete-user (--user-id N | --user-ref HEX)
//	data usage [--from YYYY-MM-DD] [--to YYYY-MM-DD]
//
// dataDir comes from config.json (DATA_DIR overrides it); --user-id needs LOG_HASH_SECRET from .env.
package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"slices"
	"strings"
	"text/tabwriter"

	"retailcare/assistant-gateway/internal/gateway"
)

const (
	usage = `usage:
  data export [--out FILE] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--all]
  data delete-user (--user-id N | --user-ref HEX)
  data usage [--from YYYY-MM-DD] [--to YYYY-MM-DD]`
	title = "LỆNH DỮ LIỆU KHÔNG CHẠY ĐƯỢC"
)

func option(args []string, name string) string {
	if i := slices.Index(args, name); i >= 0 && i+1 < len(args) {
		return args[i+1]
	}
	return ""
}

func fail(message string) {
	fmt.Fprintln(os.Stderr, message)
	os.Exit(1)
}

func dataDir() (string, error) {
	// DATA_DIR overrides config.json when set, as for every setting.
	if value, set := os.LookupEnv("DATA_DIR"); set {
		return value, nil
	}
	file, err := gateway.ReadConfigFile()
	if err != nil {
		return "", err
	}
	object, _ := file.(map[string]any)
	value, ok := object["dataDir"].(string)
	if !ok || strings.TrimSpace(value) == "" {
		return "", errors.New(`config.json: thiếu "dataDir"`)
	}
	return value, nil
}

func main() {
	if len(os.Args) < 2 {
		fail(usage)
	}
	command, args := os.Args[1], os.Args[2:]
	if _, err := os.Stat(".env"); err == nil {
		if err := gateway.LoadEnvFile(".env"); err != nil {
			gateway.ExitWithConfigError(title, err, "Sửa .env rồi chạy lại.")
		}
	}
	dir, err := dataDir()
	if err != nil {
		gateway.ExitWithConfigError(title, err, "Sửa config.json rồi chạy lại.")
	}
	from, to := option(args, "--from"), option(args, "--to")

	switch command {
	case "export":
		samples := gateway.BuildDataset(gateway.ReadStream(dir, "llm_calls", from, to), gateway.ReadStream(dir, "events", from, to),
			slices.Contains(args, "--all"))
		var lines strings.Builder
		good := 0
		for _, sample := range samples {
			lines.WriteString(gateway.MarshalLine(sample))
			if sample.Meta.Good {
				good++
			}
		}
		if out := option(args, "--out"); out != "" {
			if err := os.WriteFile(out, []byte(lines.String()), 0o644); err != nil {
				fail(err.Error())
			}
			fmt.Fprintf(os.Stderr, "%d samples (%d good) -> %s\n", len(samples), good, out)
		} else {
			fmt.Print(lines.String())
		}
	case "delete-user":
		userRef := option(args, "--user-ref")
		if userID := option(args, "--user-id"); userID != "" {
			secret := strings.TrimSpace(os.Getenv("LOG_HASH_SECRET"))
			if secret == "" {
				gateway.ExitWithConfigError(title, errors.New(".env: thiếu LOG_HASH_SECRET (cần để băm --user-id)"), "Thêm vào .env rồi chạy lại.")
			}
			mac := hmac.New(sha256.New, []byte(secret))
			mac.Write([]byte(userID))
			userRef = hex.EncodeToString(mac.Sum(nil))[:32]
		}
		if userRef == "" {
			fail(usage)
		}
		removed, err := gateway.DeleteUser(dir, userRef)
		if err != nil {
			fail(err.Error())
		}
		fmt.Fprintf(os.Stderr, "removed %d log lines of %s; restart the Gateway so it drops the cached consent\n", removed, userRef)
	case "usage":
		table := tabwriter.NewWriter(os.Stdout, 0, 0, 2, ' ', tabwriter.AlignRight)
		fmt.Fprintln(table, "day\tcalls\tdegraded\tgpu_seconds\tavg_latency_ms\t")
		for _, day := range gateway.UsageByDay(gateway.ReadStream(dir, "ops", from, to)) {
			fmt.Fprintf(table, "%s\t%d\t%d\t%d\t%d\t\n", day.Day, day.Calls, day.Degraded, day.GPUSeconds, day.AvgLatencyMs)
		}
		table.Flush()
	default:
		fail(usage)
	}
}
