FROM node:24-bookworm-slim AS web
WORKDIR /src
COPY apps/web/package.json apps/web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY apps/web/ ./
ARG VITE_ENABLE_UPLOAD=true
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0-noble AS api
WORKDIR /src
COPY apps/api/src/AccentSteps.Api/AccentSteps.Api.csproj ./
RUN dotnet restore
COPY apps/api/src/AccentSteps.Api/ ./
COPY --from=web /src/dist/ ./wwwroot/
RUN dotnet publish -c Release --no-restore -o /publish -p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg haproxy ca-certificates libasound2t64 libssl3t64 libcurl4t64 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=api /publish/ ./
COPY deploy/start-render.sh deploy/haproxy.cfg ./
RUN install -d -m 700 -o app -g app /app/Recordings
USER app
ENV PORT=10000
EXPOSE 10000
CMD ["sh", "-c", "exec dotnet AccentSteps.Api.dll --urls http://0.0.0.0:$PORT"]
