FROM python:3.10-slim-bullseye
WORKDIR /gamegains
COPY requirements.txt .
RUN pip3 install -r requirements.txt
COPY . .

# Copy and make wait script executable
COPY wait-for-contract.sh /gamegains/backend/wait-for-contract.sh
RUN chmod +x /gamegains/backend/wait-for-contract.sh

WORKDIR ./gamegains
EXPOSE 8000

# Create initial database seed
RUN python3 manage.py migrate
RUN cp db.sqlite3 db_seed.sqlite3

# Create startup script
COPY init-db.sh /gamegains/backend/init-db.sh
RUN chmod +x /gamegains/backend/init-db.sh

# Default command - will be overridden by docker-compose
CMD ["python", "manage.py", "runserver", "0.0.0.0:8000"]