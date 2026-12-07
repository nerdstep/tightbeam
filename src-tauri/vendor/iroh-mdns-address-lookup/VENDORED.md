# A copy of iroh-mdns-address-lookup

This is `iroh-mdns-address-lookup` 0.6.1 from crates.io (MIT OR Apache-2.0, by the n0 team), with one change. `[patch.crates-io]` in `src-tauri/Cargo.toml` puts it in place of the published crate. Its example and its tests' dependencies were left out.

## The change

In `src/lib.rs`, marked `Tightbeam:`. Whenever the endpoint's addresses change, each of its IPv4 addresses is given to swarm-discovery as an adapter to listen and send on (`add_interface_v4`), and one that's gone is taken away.

## Why

Without it, swarm-discovery joins the mDNS group once, on the adapter the system calls the default. On a Windows PC with Hyper-V, WSL or Windows Sandbox turned on, that's a virtual adapter and not the Wi-Fi. Tightbeam there hears nobody on the network and answers nobody, so neither computer lists the other, though both are on the same Wi-Fi.

Seen between a Windows PC and a Mac on 0.8.0. With the virtual adapter turned off, they found each other at once. With it on, `nearby` built on the published crate missed the Mac three times out of three, and built on this copy found it three times out of three.

## When it goes

When a release of the crate does this itself. Then delete this folder and the `[patch.crates-io]` lines. Upstream knows:

- [rkuhn/swarm-discovery#33](https://github.com/rkuhn/swarm-discovery/issues/33) describes the default-adapter join, and Windows with WSL as a case.
- [n0-computer/iroh-address-lookups#26](https://github.com/n0-computer/iroh-address-lookups/issues/26) asks for a way to pass adapters in.
- [n0-computer/iroh-address-lookups#7](https://github.com/n0-computer/iroh-address-lookups/pull/7) keeps a socket for every usable adapter. It's open, with changes asked for.

## Moving to a newer version before then

Copy the new version's `Cargo.toml` and `src/lib.rs` from the registry over these, take the example and the dev-dependencies out of `Cargo.toml` again, and put the marked change back. `cargo run --example nearby` in `src-tauri/` shows whether this computer still finds the others.
