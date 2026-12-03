//! Probe: can a third-party program CPI into TxLINE txoracle (validate_fixture_for_tree / validate_stat_v4)
//! with a PDA as the `user`/`payer` signer, and read the bool return data?
//! ix data = [bump: u8] ++ raw txoracle instruction data (8-byte discriminator + borsh args)
//! accounts[0] = txoracle program; accounts[1..] passed through verbatim; the PDA ["resolver"] is marked signer.
use solana_program::{
    account_info::AccountInfo, entrypoint, entrypoint::ProgramResult, instruction::{AccountMeta, Instruction},
    msg, program::{get_return_data, invoke_signed, set_return_data}, pubkey::Pubkey,
};

entrypoint!(process);

fn process(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let bump = data[0];
    let target = &accounts[0];
    let pda = Pubkey::create_program_address(&[b"resolver", &[bump]], program_id)?;
    let metas: Vec<AccountMeta> = accounts[1..]
        .iter()
        .map(|a| AccountMeta { pubkey: *a.key, is_signer: a.is_signer || *a.key == pda, is_writable: a.is_writable })
        .collect();
    let ix = Instruction { program_id: *target.key, accounts: metas, data: data[1..].to_vec() };
    msg!("probe: CPI into {} as PDA {}", target.key, pda);
    invoke_signed(&ix, &accounts[1..], &[&[b"resolver", &[bump]]])?;
    match get_return_data() {
        Some((pid, ret)) if pid == *target.key => {
            msg!("probe: CPI ok, return data from txoracle = {:?}", ret);
            set_return_data(&ret);
        }
        other => msg!("probe: CPI ok, no return data from target ({:?})", other.map(|(p, _)| p)),
    }
    Ok(())
}
