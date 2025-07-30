FROM node:20.18.0-alpine
WORKDIR /gamegains/
COPY package.json ./
RUN npm install && npm cache clean --force
COPY . .
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host"]
