#!/usr/bin/env bun
import { Keypair } from '@solana/web3.js';
import bs58 from 'bs58';

const keypair = Keypair.generate();
const privateKey = bs58.encode(keypair.secretKey);
const publicKey = keypair.publicKey.toBase58();

console.log('=== NEW SOLANA WALLET FOR MF CHEETO TIGER ===');
console.log();
console.log(`Public Key:  ${publicKey}`);
console.log(`Private Key: ${privateKey}`);
console.log();
console.log('Add these to your .env:');
console.log(`SOLANA_PUBLIC_KEY=${publicKey}`);
console.log(`SOLANA_PRIVATE_KEY=${privateKey}`);
console.log();
console.log('Fund this wallet with SOL before trading.');
