FROM alpine:3.22

RUN apk add --no-cache iptables
COPY block-private-networks.sh /usr/local/bin/block-private-networks.sh
CMD ["sh", "/usr/local/bin/block-private-networks.sh"]
