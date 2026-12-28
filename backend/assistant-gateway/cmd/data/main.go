// Command data runs data tasks on the interaction log (detailed-spec 7):
//
//	data export [--out FILE] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--all]
//	data delete-user (--user-id N | --user-ref HEX)
//	data usage [--from YYYY-MM-DD] [--to YYYY-MM-DD]
//
// dataDir and the data section (file names, masking...) come from config.json, env vars override them as for the
// Gateway; --user-id needs LOG_HASH_SECRET from .env.
package main

import (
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
  data export [--out FILE] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--all] [--split all|labeled|unlabeled|upvoted|downvoted|leak|tools|no-tools]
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

func dataConfig() (*gateway.DataConfig, error) {
	file, err := gateway.ReadConfigFile()
	if err != nil {
		return nil, err
	}
	return gateway.LoadDataConfig(gateway.Environ(), file)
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
	data, err := dataConfig()
	if err != nil {
		gateway.ExitWithConfigError(title, err, "Sửa config.json rồi chạy lại.")
	}
	from, to := option(args, "--from"), option(args, "--to")

	switch command {
	case "export":
		if split := option(args, "--split"); split != "" {
			files := gateway.ReadSessionFiles(*data, from, to)
			records := gateway.ExportSessionTurns(files, split)
			var lines strings.Builder
			for _, rec := range records {
				lines.WriteString(gateway.MarshalLine(rec))
			}
			if out := option(args, "--out"); out != "" {
				if err := os.WriteFile(out, []byte(lines.String()), 0o644); err != nil {
					fail(err.Error())
				}
				fmt.Fprintf(os.Stderr, "%d session turns (split=%s) -> %s\n", len(records), split, out)
			} else {
				fmt.Print(lines.String())
			}
			return
		}
		samples := gateway.BuildDataset(*data, gateway.ReadStream(*data, data.Streams.LlmCalls, from, to),
			gateway.ReadStream(*data, data.Streams.Events, from, to), slices.Contains(args, "--all"))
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
			userRef = gateway.UserRef(secret, userID, data.UserRefChars)
		}
		if userRef == "" {
			fail(usage)
		}
		removed, err := gateway.DeleteUser(*data, userRef)
		if err != nil {
			fail(err.Error())
		}
		fmt.Fprintf(os.Stderr, "removed %d log lines of %s; restart the Gateway so it drops the cached consent\n", removed, userRef)
	case "usage":
		table := tabwriter.NewWriter(os.Stdout, 0, 0, 2, ' ', tabwriter.AlignRight)
		fmt.Fprintln(table, "day\tcalls\tdegraded\tgpu_seconds\tavg_latency_ms\t")
		for _, day := range gateway.UsageByDay(*data, gateway.ReadStream(*data, data.Streams.Ops, from, to)) {
			fmt.Fprintf(table, "%s\t%d\t%d\t%d\t%d\t\n", day.Day, day.Calls, day.Degraded, day.GPUSeconds, day.AvgLatencyMs)
		}
		table.Flush()
	default:
		fail(usage)
	}
}
