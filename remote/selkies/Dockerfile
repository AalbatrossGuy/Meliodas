FROM lscr.io/linuxserver/firefox:1162.0.1build1-1xtradeb1.2404.1-ls146

COPY browser/distribution/policies.json /usr/lib/firefox/distribution/policies.json
COPY browser/prefs/autoconfig.js /usr/lib/firefox/defaults/pref/autoconfig.js
COPY browser/prefs/meliodas.cfg /tmp/meliodas.cfg
COPY remote/prefs/remote.cfg /tmp/remote.cfg
RUN cat /tmp/meliodas.cfg /tmp/remote.cfg > /usr/lib/firefox/meliodas.cfg \
    && rm /tmp/meliodas.cfg /tmp/remote.cfg
