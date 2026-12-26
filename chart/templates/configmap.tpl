---
apiVersion: v1
kind: ConfigMap
metadata:
  name: {{ .Chart.Name }}-config
data:
  default.conf: |-
    server {
      listen       80;
      listen  [::]:80;
      server_name  localhost;

      root   /usr/share/nginx/html;
      index  index.html;

      # serve index.html for all other paths (required by React Router)
      location / {
          try_files $uri /index.html;
      }

      # redirect server error pages to the static page /50x.html
      error_page   500 502 503 504  /50x.html;
    }
