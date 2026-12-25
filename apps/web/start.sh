#!/bin/sh
set -e
# nginx asks the name server again every 10 s, so that a new API container is found. It does not
# complete short names: in Kubernetes, API_URL needs the full name of the service.
server=$(awk '$1 == "nameserver" { print ($2 ~ /:/ ? "[" $2 "]" : $2); exit }' /etc/resolv.conf)
cat > /tmp/api.conf <<EOT
resolver $server valid=10s ipv6=off;
set \$api ${API_URL:-http://api:8790};
EOT
exec nginx -g 'daemon off;'
