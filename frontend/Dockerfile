FROM node:20-alpine AS build

WORKDIR /app

COPY package.json ./
RUN NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection" npm install --no-audit --no-fund --maxsockets=5 --fetch-timeout=15000

COPY . .
RUN npm run build

FROM nginx:1.24-alpine

COPY --from=build /app/dist /usr/share/nginx/html
RUN printf 'server {\n    listen 80;\n    root /usr/share/nginx/html;\n    index index.html;\n    location / {\n        try_files $uri $uri/ /index.html;\n    }\n}\n' > /etc/nginx/conf.d/default.conf

EXPOSE 80
