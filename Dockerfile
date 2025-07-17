FROM node:20.13.1-alpine
WORKDIR /gamegains-r/
COPY package.json package-lock.json ./
RUN npm ci && npm cache clean --force
COPY . .
CMD ["npm", "run", "dev"]
