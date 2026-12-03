//! Minimal CPI proxy used to validate that pm-AMM accepts a PDA (owned/derived by ANOTHER program)
//! as `market.authority`. The PDA ["house"] signs via invoke_signed for any forwarded pm-AMM ix.
//! data = [bump, ...target_ix_data]; accounts = [target_program, ...target_ix_accounts]
use solana_program::{
    account_info::AccountInfo, entrypoint, entrypoint::ProgramResult,
    instruction::{AccountMeta, Instruction}, program::invoke_signed, pubkey::Pubkey,
};

entrypoint!(process);

fn process(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let bump = data[0];
    let pda = Pubkey::create_program_address(&[b"house", &[bump]], program_id)?;
    let target = &accounts[0];
    let metas = accounts[1..]
        .iter()
        .map(|a| AccountMeta {
            pubkey: *a.key,
            is_signer: a.is_signer || *a.key == pda,
            is_writable: a.is_writable,
        })
        .collect();
    let ix = Instruction { program_id: *target.key, accounts: metas, data: data[1..].to_vec() };
    invoke_signed(&ix, accounts, &[&[b"house", &[bump]]])
}
