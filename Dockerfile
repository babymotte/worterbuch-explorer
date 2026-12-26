FROM node:26-alpine AS worterbuch-explorer-builder
WORKDIR /src
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.30-alpine
WORKDIR /app
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=worterbuch-explorer-builder /src/dist /usr/share/nginx/html
