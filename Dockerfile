FROM node:20-alpine

WORKDIR /usr/src/app

COPY package*.json ./

# Changed npm ci to npm install --omit=dev
RUN npm install --omit=dev

COPY . .

EXPOSE 13641

CMD ["node", "server.js"]