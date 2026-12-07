# Builds Jarvis Web and serves it as a static site with Caddy.
#   docker build --build-arg VITE_JARVIS_SERVER=https://jarvis.example.com -t jarvis-web .
#   docker run --rm -p 8080:8080 jarvis-web

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The Jarvis Cloud address the page offers first. Users can change it on the sign-in page.
ARG VITE_JARVIS_SERVER=""
ENV VITE_JARVIS_SERVER=$VITE_JARVIS_SERVER
RUN npm run build

FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
EXPOSE 8080
