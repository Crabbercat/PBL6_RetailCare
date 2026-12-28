package gateway

import (
	"encoding/json"
	"fmt"
	"os"
	"regexp"
	"slices"
	"strings"
)

// ContractTool is one tool of the contract (detailed-spec 5.2, plus the UC-01 lookups of P3/P4), owned by the
// Gateway: `toolsFile` (contract/tools.json) says what each tool does and what arguments it takes. The Gateway alone
// decides which tools the model sees, and ignores any tools a client sends, so a client cannot rewrite a description
// or a schema. The browser gets the same definitions from GET /config, validates arguments against them and runs the
// API calls. This is a quality boundary, not a security one: the REST API decides permissions.
type ContractTool struct {
	Name        string     `json:"name"`
	Kind        string     `json:"kind"`
	Roles       []UserRole `json:"roles"`
	Description string     `json:"description"`
	// JSON Schema (type "object") of the arguments, kept byte for byte so the model sees the contract as written.
	Parameters json.RawMessage `json:"parameters"`
}

// OllamaTool is one entry of an Ollama `tools` list.
type OllamaTool struct {
	Type     string `json:"type"`
	Function struct {
		Name        string          `json:"name"`
		Description string          `json:"description"`
		Parameters  json.RawMessage `json:"parameters"`
	} `json:"function"`
}

var (
	toolFields = []string{"name", "kind", "roles", "description", "parameters"}
	snakeCase  = regexp.MustCompile(`^[a-z][a-z0-9_]*$`)
)

// LoadToolContract reads and checks the contract; every problem is reported at once, so the Gateway never starts on a
// bad one.
func LoadToolContract(file string) ([]ContractTool, error) {
	text, err := os.ReadFile(file)
	var root struct {
		Tools []json.RawMessage `json:"tools"`
	}
	if err == nil {
		err = json.Unmarshal(text, &root)
	}
	if err != nil {
		var probe any
		if json.Unmarshal(text, &probe) == nil {
			return nil, newConfigError(fmt.Sprintf(`%s: phải là { "tools": [...] }`, file))
		}
		return nil, newConfigError(fmt.Sprintf("%s: không đọc được (%s)", file, err))
	}
	if root.Tools == nil {
		return nil, newConfigError(fmt.Sprintf(`%s: phải là { "tools": [...] }`, file))
	}
	var problems []string
	names := map[string]bool{}
	tools := make([]ContractTool, 0, len(root.Tools))
	for i, raw := range root.Tools {
		var fields map[string]json.RawMessage
		if json.Unmarshal(raw, &fields) != nil || fields == nil {
			problems = append(problems, fmt.Sprintf("%s: tools[%d] phải là object", file, i))
			continue
		}
		var name string
		where := fmt.Sprintf("%s: tools[%d]", file, i)
		if json.Unmarshal(fields["name"], &name) == nil && fields["name"] != nil {
			where += " (" + name + ")"
		}
		var unknown []string
		for key := range fields {
			if !slices.Contains(toolFields, key) {
				unknown = append(unknown, key)
			}
		}
		slices.Sort(unknown)
		for _, key := range unknown {
			problems = append(problems, fmt.Sprintf(`%s: khóa lạ "%s"`, where, key))
		}
		switch {
		case !snakeCase.MatchString(name):
			problems = append(problems, where+`: "name" phải là snake_case`)
		case names[name]:
			problems = append(problems, where+": trùng tên")
		default:
			names[name] = true
		}
		var kind string
		if json.Unmarshal(fields["kind"], &kind) != nil || (kind != "read" && kind != "write") {
			problems = append(problems, where+`: "kind" phải là read hoặc write`)
		}
		var roles []UserRole
		rolesOK := json.Unmarshal(fields["roles"], &roles) == nil && len(roles) > 0
		for _, role := range roles {
			rolesOK = rolesOK && slices.Contains(Roles, role)
		}
		if !rolesOK {
			problems = append(problems, where+`: "roles" phải là mảng khác rỗng gồm TECHNICIAN, CUSTOMER`)
		}
		var description string
		if json.Unmarshal(fields["description"], &description) != nil || strings.TrimSpace(description) == "" {
			problems = append(problems, where+`: "description" phải là chuỗi không rỗng`)
		}
		var parameters struct {
			Type string `json:"type"`
		}
		if json.Unmarshal(fields["parameters"], &parameters) != nil || parameters.Type != "object" {
			problems = append(problems, where+`: "parameters" phải là JSON Schema có "type": "object"`)
		}
		tools = append(tools, ContractTool{Name: name, Kind: kind, Roles: roles, Description: description, Parameters: fields["parameters"]})
	}
	if len(problems) > 0 {
		return nil, &ConfigError{Problems: problems}
	}
	return tools, nil
}

// ToolsFor returns the tools the model may see for this role and level: read tools at GOAL_R, read and write tools at
// GOAL, none below.
func ToolsFor(contract []ContractTool, role UserRole, level FeatureLevel) []ContractTool {
	tools := []ContractTool{}
	if level != LevelGoalR && level != LevelGoal {
		return tools
	}
	for _, tool := range contract {
		if slices.Contains(tool.Roles, role) && (level == LevelGoal || tool.Kind == "read") {
			tools = append(tools, tool)
		}
	}
	return tools
}

// ToOllamaTool converts a contract tool to the Ollama format.
func ToOllamaTool(tool ContractTool) OllamaTool {
	var out OllamaTool
	out.Type = "function"
	out.Function.Name = tool.Name
	out.Function.Description = tool.Description
	out.Function.Parameters = tool.Parameters
	return out
}
