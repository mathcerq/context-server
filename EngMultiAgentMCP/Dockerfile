FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
ARG JWT_SECRET=build-placeholder
ENV JWT_SECRET=$JWT_SECRET
RUN npm run build
EXPOSE 3100
CMD ["npx", "next", "start", "-H", "0.0.0.0", "-p", "3100"]
