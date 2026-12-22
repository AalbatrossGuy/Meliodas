#!/bin/sh
set -eu

rm -f /run/firewall-ready
iptables -F OUTPUT
iptables -A OUTPUT -o lo -j ACCEPT
iptables -A OUTPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
for private_network in 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 100.64.0.0/10 169.254.0.0/16; do
  iptables -A OUTPUT -d "$private_network" -j REJECT
done
if [ "$(cat /proc/sys/net/ipv6/conf/all/disable_ipv6 2>/dev/null || echo 1)" = "0" ]; then
  ip6tables -F OUTPUT
  ip6tables -A OUTPUT -o lo -j ACCEPT
  ip6tables -A OUTPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
  for neighbour_message in router-solicitation neighbour-solicitation neighbour-advertisement; do
    ip6tables -A OUTPUT -p ipv6-icmp --icmpv6-type "$neighbour_message" -j ACCEPT
  done
  for private_network in fc00::/7 fe80::/10 ::ffff:0:0/96 64:ff9b::/96; do
    ip6tables -A OUTPUT -d "$private_network" -j REJECT
  done
fi
touch /run/firewall-ready
exec sleep infinity
