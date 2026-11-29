# Stage 1: Build React frontend
FROM node:22-bookworm-slim AS frontend

WORKDIR /app

COPY package.json package-lock.json ./

RUN npm ci

COPY . .

RUN npm run build


# Stage 2: PHP, Apache and Python
FROM php:8.3-apache-bookworm

ENV TZ=Asia/Manila
ENV STEAK_PYTHON=/opt/venv/bin/python
ENV OPENBLAS_NUM_THREADS=1
ENV OMP_NUM_THREADS=1
ENV MKL_NUM_THREADS=1

# Install system dependencies
RUN apt-get update && apt-get install -y \
    python3 \
    python3-venv \
    ca-certificates \
    libzip-dev \
    libonig-dev \
    libxml2-dev \
    && docker-php-ext-install \
    pdo_mysql \
    mysqli \
    zip \
    mbstring \
    && rm -rf /var/lib/apt/lists/*

# Install Python forecasting dependencies
COPY requirements.txt /tmp/requirements.txt

RUN python3 -m venv /opt/venv \
    && /opt/venv/bin/pip install --no-cache-dir \
    -r /tmp/requirements.txt

# Configure Apache
RUN a2enmod rewrite headers

WORKDIR /var/www/html

# Copy built React frontend
COPY --from=frontend /app/dist/ /var/www/html/

# Copy PHP backend
COPY api/ /var/www/html/api/

# Copy production configuration template
RUN cp api/config.example.php api/config.php

# TiDB SSL certificate
COPY certs/tidb-ca.pem /etc/ssl/certs/tidb-ca.pem

ENV SSS_DB_SSL_CA=/etc/ssl/certs/tidb-ca.pem

# Copy Python forecasting engine
COPY python/ /var/www/html/python/

# Apache configuration
COPY apache.conf /etc/apache2/sites-available/000-default.conf

# PHP runtime configuration
RUN printf "date.timezone=Asia/Manila\n\
memory_limit=256M\n\
max_execution_time=300\n\
max_input_time=300\n\
upload_max_filesize=20M\n\
post_max_size=25M\n\
display_errors=Off\n\
log_errors=On\n" \
> /usr/local/etc/php/conf.d/app.ini

EXPOSE 80

CMD ["apache2-foreground"]