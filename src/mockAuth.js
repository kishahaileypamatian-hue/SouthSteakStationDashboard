// Demo only: accounts are kept in memory and disappear on refresh.
const accounts = [{ name: 'Demo', username: 'demo', email: 'demo@southsteak.com', password: 'Steak123!' }];
const delay = () => new Promise(resolve => setTimeout(resolve, 1100));

// Screenshot-driven mock only. A real reset must verify a server-issued reset token.
export async function changePassword(email, password) {
  await delay();
  const account = accounts.find(account => account.email === email.trim().toLowerCase());
  if (!account) throw new Error('No mock account uses this email. Check the address or create an account first.');
  account.password = password;
}

export async function loginAccount(email, password) {
  await delay();
  return accounts.some(account => account.email === email.trim().toLowerCase() && account.password === password);
}

export async function registerAccount(values) {
  await delay();
  const email = values.email.trim().toLowerCase();
  const username = values.username.trim();
  if (accounts.some(account => account.email === email)) throw new Error('An account with this email already exists. Please log in or use another email.');
  if (accounts.some(account => account.username.toLowerCase() === username.toLowerCase())) throw new Error('This username is already taken. Please choose another.');
  accounts.push({ name: values.name.trim(), username, email, password: values.password });
}
