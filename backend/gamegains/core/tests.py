from django.test import TestCase
from .wallet import Wallet
# Create your tests here.

class TestWallet(TestCase):
    def setUp(self):
        pass
    
    def test_wallet(self):
        wallet = Wallet()
        balance = wallet.balance()
        print("BALANCE: ", balance)

    def test_send(self):
        wallet = Wallet(None, Wallet.Network.DEV)
        carly_key = "9Lvkog8SRJkRwiZnH8DK6oTzkFjfgbaUarmmLTjgdav6"
        balance_before = wallet.balance()
        print("BALANCE BEFORE: ", balance_before)
        tx = wallet.send(None, carly_key, 1)
        print("TX: ", tx)
        balance_after = wallet.balance()
        print("BALANCE AFTER: ", balance_after)
        # self.assertNotEqual(balance_before, balance_after)

    def test_recieve(self):
        # wallet = Wallet(None, Wallet.Network.DEV)
        # carly_key = "9Lvkog8SRJkRwiZnH8DK6oTzkFjfgbaUarmmLTjgdav6"
        # balance_before = wallet.balance()
        # print("BALANCE BEFORE: ", balance_before)
        # tx = wallet.send(carly_key, None, 1)
        # print("TX: ", tx)
        # balance_after = wallet.balance()
        # print("BALANCE AFTER: ", balance_after)
        # # self.assertNotEqual(balance_before, balance_after)
