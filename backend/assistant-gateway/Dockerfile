FROM golang:1.27-alpine AS build
WORKDIR /src
COPY go.mod ./
COPY cmd ./cmd
COPY internal ./internal
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/gateway ./cmd/gateway \
 && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/gateway-data ./cmd/data

FROM alpine:3.22
RUN adduser -D -h /home/gateway gateway
WORKDIR /app
# Settings: /app/config.json (paths in it are relative to /app). Model endpoint: mounted at
# /home/gateway/.config/retail-care/assistant-gateway/config.json (see compose.yaml). Env: secrets only.
COPY --from=build /out/gateway /out/gateway-data /usr/local/bin/
COPY config.json ./
COPY prompts ./prompts
COPY kb ./kb
COPY contract ./contract
RUN mkdir -p /app/data && chown gateway:gateway /app/data
USER gateway
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8090/healthz || exit 1
CMD ["gateway"]
