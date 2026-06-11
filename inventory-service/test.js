async function fireConcurrentRequests() {
    const TOTAL_USERS = 50;
    console.log(`Firing ${TOTAL_USERS} concurrent reservation requests...\n`);

    const requests = Array.from({ length: TOTAL_USERS }).map((_, index) => {
        return fetch('http://localhost:3002/api/inventory/reserve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventId: 'EVT-001',
            userId: `test_user_${index + 1}`
          })
        })
        .then(async (res) => {
          const data = await res.json();
          return { status: res.status, data };
        })
        .catch(err => ({ status: 500, data: { error: err.message } }));
    });
    const results = await Promise.all(requests);
    
    const successes = results.filter(r => r.status === 200).length;
    const conflicts = results.filter(r => r.status === 409).length;
    const soldOuts = results.filter(r => r.status === 400).length;
    
    console.log(`\n --- TEST RESULTS ---`);
    console.log(` Successful Reservations: ${successes}`);
    console.log(` Failed (Max Retries Exhausted): ${conflicts}`);
    console.log(`------------------------\n`);
}

fireConcurrentRequests();