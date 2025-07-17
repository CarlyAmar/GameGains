FROM python:3.10-slim-bullseye
WORKDIR /gamegains
COPY requirements.txt .
RUN pip3 install -r requirements.txt
COPY . .
WORKDIR ./gamegains
EXPOSE 8000
RUN python3 manage.py migrate
CMD ["python", "manage.py", "runserver", "0.0.0.0:8000"]