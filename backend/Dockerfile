FROM python:3.10-slim-bullseye
WORKDIR /gamegains

# Install system dependencies
RUN apt-get update && apt-get install -y \
    bc \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Install Solana CLI
RUN curl -sSfL https://release.solana.com/v1.18.18/install | sh
ENV PATH="/root/.local/share/solana/install/active_release/bin:$PATH"

COPY requirements.txt .
RUN pip3 install -r requirements.txt
COPY . .

# Copy and make scripts executable
COPY wait-for-contract.sh /gamegains/backend/wait-for-contract.sh
COPY fund_local_accounts.sh /gamegains/backend/fund_local_accounts.sh
RUN chmod +x /gamegains/backend/wait-for-contract.sh
RUN chmod +x /gamegains/backend/fund_local_accounts.sh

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