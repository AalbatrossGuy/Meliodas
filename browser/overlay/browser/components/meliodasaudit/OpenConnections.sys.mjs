function ask(request) {
  const dashboard = Cc["@mozilla.org/network/dashboard;1"].getService(
    Ci.nsIDashboard
  );
  return new Promise(resolve => dashboard[request](resolve));
}

function isLocal(address) {
  return /^(127\.|::1$|localhost$)/.test(address);
}

export async function openConnections() {
  const [{ sockets }, { entries }] = await Promise.all([
    ask("requestSockets"),
    ask("requestDNSInfo"),
  ]);
  const hostsByAddress = new Map();
  for (const { hostname, hostaddr } of entries) {
    for (const address of hostaddr) {
      const hosts = hostsByAddress.get(address) ?? new Set();
      hostsByAddress.set(address, hosts.add(hostname));
    }
  }
  const active = sockets.filter(
    ({ active: isOpen, host }) => isOpen && !isLocal(host)
  );
  return active.map(({ host, port, sent, received }) => ({
    address: host,
    port,
    sent,
    received,
    hosts: [...(hostsByAddress.get(host) ?? [])],
  }));
}
