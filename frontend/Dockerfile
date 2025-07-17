FROM node:20.13.1-alpine
WORKDIR /gamegains/
COPY package.json package-lock.json ./
RUN npm ci && npm cache clean --force && npm install @solana/web3.js
COPY . .
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host"]
