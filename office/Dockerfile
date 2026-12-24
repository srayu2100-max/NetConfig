# The NetConfig office server in a container. Build it in the unpacked NetConfig-Office folder: docker compose up -d --build
FROM node:24-alpine
WORKDIR /app
COPY . .
RUN mkdir /data && chown node:node /data
USER node
ENV OFFICE_DATA=/data NODE_ENV=production
VOLUME /data
EXPOSE 8443
HEALTHCHECK --interval=60s --timeout=5s CMD wget -q --no-check-certificate -O /dev/null https://127.0.0.1:8443/health || wget -q -O /dev/null http://127.0.0.1:8443/health
CMD ["node", "office/main.js", "serve"]
