FROM node:20-alpine

WORKDIR /app

# Install dependencies
COPY package.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/

RUN npm install --prefix backend
RUN npm install --prefix frontend

# Copy source
COPY backend/ ./backend/
COPY frontend/ ./frontend/

# Build React frontend
RUN npm run build --prefix frontend

# Create data directory
RUN mkdir -p ./backend/data

EXPOSE 3001

CMD ["node", "backend/server.js"]
