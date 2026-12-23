FROM node:20-alpine

WORKDIR /usr/src/app

COPY package*.json ./

# The exact versions in package-lock.json
RUN npm ci --omit=dev

COPY . .

EXPOSE 13641

CMD ["node", "server.js"]