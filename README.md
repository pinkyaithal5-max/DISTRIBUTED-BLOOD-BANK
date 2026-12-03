# HemoNet — Distributed Blood Bank Network

**Course:** BCS515D – Distributed Systems  
**Assignment:** Design and Implementation of a Distributed Application  
**Technology:** HTML, CSS, JavaScript, Node.js (built-in modules only)

HemoNet is an educational distributed application prototype. It models three independent blood bank services that communicate over HTTP. Each node has its own port and persistent JSON state file.

> **Safety note:** This is an academic demonstration only. It is not suitable for real hospital or blood-bank operations.

## 1. Requirements

- Node.js 18 or later
- A modern browser
- No external npm packages required

## 2. Run the project

1. Download or clone this repository.
2. Open the project folder in VS Code or a terminal.
3. Run:

   ```bash
   npm start
   ```

   Or run `node start.js`.

4. Wait until the terminal shows all three node services and the gateway have started.
5. Open **http://localhost:3000** in your browser.

Stop all services with `Ctrl + C`.

## 3. Architecture

```text
                         Browser UI
                             |
                       HTTP / JSON
                             |
                    Gateway :3000
                    /      |      \
             HTTP/RPC   HTTP/RPC   HTTP/RPC
                /          |          \
          Node BB1     Node BB2     Node BB3
          :4101        :4102        :4103
             |            |            |
          BB1.json     BB2.json     BB3.json
          (local)      (local)      (local)
```

Each node is an independent Node.js HTTP service. The gateway coordinates browser requests and calls the nodes over HTTP. Each node stores its own state in `data/BB1.json`, `data/BB2.json`, or `data/BB3.json`.

## 4. Implemented distributed-system concepts

| Concept | Where it is demonstrated |
|---|---|
| Distributed architecture | Three independently listening node services |
| Resource sharing | Blood inventory is exposed and replicated across nodes |
| Request-reply protocol | JSON HTTP request and response endpoints |
| RPC | Gateway invokes remote `getInventory()` procedure through `/rpc/inventory` |
| Distributed file service | Each node reads and writes its own persistent JSON state |
| Name service | Gateway maintains node-name to network-address mapping |
| Physical clock | Each node has a simulated clock offset; synchronization action averages offset toward reference |
| Logical clock | Lamport-style counter increments on node events and requests |
| Distributed mutual exclusion | Coordinator acquires an expiring lock before a transaction |
| Leader election | Bully-style election selects highest available node identifier |
| Consensus | Election result is distributed to reachable nodes as a simplified majority-agreement demonstration |
| Distributed transaction | Blood request uses prepare and commit/abort phases |
| Two-Phase Commit | All nodes vote YES before coordinator commits; otherwise transaction aborts |
| Concurrency control | Lock serializes inventory transactions at the selected coordinator |
| Failure handling | Failure lab marks a node unavailable; requests detect failed participants |
| Recovery | Node is brought back using its persistent JSON state |
| Replication | Committed inventory is copied to reachable nodes |

## 5. Module-wise explanation

### Module 1 — Node services
`node-server.js` starts an independent HTTP server for each blood bank. Each node owns its inventory, logical clock, clock offset, prepared transactions, lock and event history.

### Module 2 — Gateway and name service
`gateway.js` serves the browser interface and stores the node directory. It resolves a node ID to its host and port and coordinates requests.

### Module 3 — Request-reply and RPC
The browser sends a request to the gateway. The gateway invokes node endpoints using HTTP and receives JSON replies. `/rpc/inventory` demonstrates a remote procedure call style operation.

### Module 4 — Distributed mutual exclusion
Before changing inventory, the coordinator asks its selected node to acquire a lock. The lock has an owner and expiry time. It is released after the transaction.

### Module 5 — Two-Phase Commit
1. **Prepare:** The coordinator asks each participant to reserve the requested units and vote YES or NO.
2. **Decision:** If every participant votes YES, the coordinator sends COMMIT. If any participant votes NO or is unreachable, it sends ABORT.
3. **Replication:** After commit, the updated inventory is copied to reachable nodes.

### Module 6 — Election and clocks
The election endpoint runs a simplified Bully-style demonstration. Node IDs are ordered and the highest available ID is selected. Each node also maintains a Lamport counter. Physical clock offsets are simulated for the clock synchronization demonstration.

### Module 7 — Failure and recovery
The failure lab makes a node unavailable to application requests. Recovery re-enables the service and reloads its saved JSON state. This is a controlled simulation, not automatic crash detection.

## 6. Suggested demonstration sequence

1. Start the project and show three online nodes.
2. Compare the inventory across nodes.
3. Request one unit of a blood group and show the YES votes and commit.
4. Show that the inventory is replicated.
5. Run leader election and identify the selected leader.
6. Synchronize physical clocks and show logical clock values.
7. Open a node's distributed state file.
8. Simulate failure of BB2.
9. Attempt a transaction and show that it aborts because a participant is unavailable.
10. Recover BB2 and refresh the dashboard.

## 7. Test cases

| Test | Action | Expected result |
|---|---|---|
| TC01 | Start all services | Three nodes show Online |
| TC02 | Refresh dashboard | Node status and inventory are displayed |
| TC03 | Request 1 unit of A+ | All participants vote YES; transaction commits |
| TC04 | Request more units than available | A participant votes NO; transaction aborts |
| TC05 | Run leader election | Highest available node ID is selected |
| TC06 | Synchronize clocks | Clock offsets are adjusted |
| TC07 | Open BB1 file | Persistent JSON state is displayed |
| TC08 | Fail BB2 | BB2 becomes unavailable |
| TC09 | Request blood while BB2 is offline | Transaction aborts |
| TC10 | Recover BB2 | BB2 returns online with saved state |

## 8. GitHub upload

1. Create a new repository on GitHub, for example `distributed-blood-bank-network`.
2. Extract this project folder.
3. Upload all files and folders, including `public/` and `data/`.
4. Commit and push the source code.

You can also use Git:

```bash
git init
git add .
git commit -m "Add distributed blood bank network project"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/distributed-blood-bank-network.git
git push -u origin main
```

**Important:** GitHub Pages can host static HTML/CSS/JS, but it cannot run these Node.js network services. To demonstrate the complete distributed application, run it with Node.js locally or deploy the Node.js services to a server that supports persistent processes and networking.

## 9. Limitations and academic notes

This is a working teaching prototype, not a production distributed database. The election and consensus demonstration is simplified and is not a full Raft or Paxos implementation. The lock is coordinator-local rather than a fault-tolerant global lock manager. The clock synchronization is a simplified averaging model, not NTP. The transaction coordinator is in-memory, so coordinator crash recovery and durable transaction logs are not implemented. Replication is a full inventory snapshot and is not conflict-free under concurrent writes to different coordinators.

For a viva, explain these limitations honestly and describe how production systems would use durable logs, quorum protocols, leases/fencing tokens, versioned replication and consensus algorithms.

## 10. Team contribution suggestion

- **Member 1:** Node services, HTTP/RPC, name service, file service and clocks.
- **Member 2:** Gateway, user interface, mutual exclusion, 2PC, election, replication and testing.

Both members should understand the complete architecture and transaction flow.
