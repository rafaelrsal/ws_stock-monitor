#!/bin/bash
cd /home/site/wwwroot
npx prisma migrate deploy
node dist/index.js
