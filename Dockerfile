FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY server ./server
COPY public ./public
COPY private-assets ./private-assets
RUN mkdir -p data && chown node:node data
USER node
ENV PORT=3000 HOST=0.0.0.0
EXPOSE 3000
VOLUME ["/app/data"]
CMD ["node", "server/server.js"]
