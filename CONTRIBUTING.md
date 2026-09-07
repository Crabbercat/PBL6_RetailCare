# Contributing

## Branching and delivery flow

```text
feature/<feature-name>
↓
Pull Request
↓
Code Review
↓
CI
↓
develop/integration
↓
Integration Testing
↓
main
```

## Working agreement

1. Create a `feature/<feature-name>` branch from the current integration branch.
2. Keep changes focused on a single issue.
3. Open a pull request using the repository PR template.
4. Require review and green CI before merge.
5. Merge into `develop/integration` for integration testing.
6. Promote validated changes from `develop/integration` to `main`.

## Coding conventions

- Keep domain boundaries explicit.
- Avoid cross-domain direct data access.
- Define APIs/contracts before cross-service integration.
- Keep commits small and descriptive.
