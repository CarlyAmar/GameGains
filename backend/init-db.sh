#!/bin/bash

# Initialize database by copying the seed database
echo "Initializing database from seed..."

# Remove existing database if it exists
rm -f db.sqlite3

# Copy the seed database
cp db_seed.sqlite3 db.sqlite3

# Run any new migrations that may have been added since the seed was created
echo "Running migrations..."
python3 manage.py migrate

echo "Database initialization complete."