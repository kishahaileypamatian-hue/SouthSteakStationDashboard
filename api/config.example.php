<?php

return [
    'db_host' => getenv('SSS_DB_HOST') ?: '127.0.0.1',
    'db_port' => getenv('SSS_DB_PORT') ?: '3306',
    'db_name' => getenv('SSS_DB_NAME') ?: 'south_steak_station_v1',
    'db_user' => getenv('SSS_DB_USER') ?: 'root',
    'db_password' => getenv('SSS_DB_PASSWORD') !== false
        ? getenv('SSS_DB_PASSWORD')
        : '',
    'db_ssl_ca' => getenv('SSS_DB_SSL_CA') ?: '',
    'app_url' => getenv('SSS_APP_URL') ?: 'http://localhost:5173',
    'session_timeout_seconds' => 1800,
];