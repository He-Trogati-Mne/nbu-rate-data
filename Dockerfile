FROM node:22-bookworm
WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN npm install --no-save --no-package-lock playwright && npx playwright install --with-deps chromium && npm cache clean --force
COPY scripts ./scripts
COPY reserve ./reserve
ENV NODE_ENV=production
EXPOSE 10000
CMD ["node","reserve/server.mjs"]
