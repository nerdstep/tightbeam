//! Lists the Tightbeam apps this computer finds on the network, the way the app looks for
//! them. For when two computers on the same network don't see each other.
//!
//!   cargo run --example nearby          # looks for 20 seconds
//!   cargo run --example nearby -- 60
//!
//! It joins as a stranger with a key of its own, so it pairs with nobody and the app on this
//! computer shows up in its list too. Windows may ask to let it through the firewall.

use std::time::Duration;

use anyhow::Result;
use iroh::{
    Endpoint, SecretKey,
    endpoint::{PortmapperConfig, presets},
};
use iroh_mdns_address_lookup::{DiscoveryEvent, MdnsAddressLookup};
use n0_future::StreamExt;

#[tokio::main]
async fn main() -> Result<()> {
    let seconds = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(20);
    // As `net::Network::iroh` sets it up: the LAN only, found with mDNS under the same name.
    let endpoint = Endpoint::builder(presets::Minimal)
        .secret_key(SecretKey::generate())
        .alpns(vec![b"tightbeam/1".to_vec()])
        .portmapper_config(PortmapperConfig::Disabled)
        .bind()
        .await?;
    let mdns = MdnsAddressLookup::builder().service_name("tightbeam").build(endpoint.id())?;
    endpoint.address_lookup()?.add(mdns.clone());
    let mut events = Box::pin(mdns.subscribe().await);
    println!("Looking for {seconds} seconds.");
    let _ = tokio::time::timeout(Duration::from_secs(seconds), async {
        while let Some(event) = events.next().await {
            match event {
                DiscoveryEvent::Discovered { endpoint_info, .. } => {
                    let name = endpoint_info.data.user_data().map(|u| u.to_string());
                    let addrs: Vec<_> = endpoint_info.data.ip_addrs().collect();
                    let id = endpoint_info.endpoint_id.to_string();
                    println!("found {} {:?} at {addrs:?}", &id[..8], name.unwrap_or_default());
                }
                DiscoveryEvent::Expired { endpoint_id } => {
                    println!("lost  {}", &endpoint_id.to_string()[..8]);
                }
                _ => {}
            }
        }
    })
    .await;
    Ok(())
}
