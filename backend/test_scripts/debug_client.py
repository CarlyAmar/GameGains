#!/usr/bin/env python3
"""
Simple debug script to test Solana client directly
"""

def test_solana_client():
    """Test the Solana client directly"""
    test_signature = "52kwS3HWiJgUVtWzwJYnitGLQ96nK4XzsrAGtUV72qDN27C5zPv14b6DPgymFhUex8h2cGd4JQgYHQgg4kMgsTiF"
    
    print("🔍 Testing Solana Client Configuration")
    print("=" * 60)
    
    try:
        from solders.signature import Signature
        from solana.rpc.api import Client
        from solana.rpc.types import TxOpts
        from solana.rpc.commitment import Commitment
        
        print("✅ All imports successful")
        
        # Test client creation
        client = Client("https://api.devnet.solana.com")
        print(f"✅ Client created: {client._provider.endpoint_uri}")
        print(f"✅ Client connected: {client.is_connected()}")
        
        # Test signature parsing
        sig_obj = Signature.from_string(test_signature)
        print(f"✅ Signature parsed: {sig_obj}")
        
        # Test Method 1: Basic call
        print("\n🧪 Method 1: Basic get_transaction")
        try:
            response = client.get_transaction(sig_obj)
            print(f"   Response: {response}")
            print(f"   Has value: {response.value is not None}")
            if response.value:
                print(f"   Value type: {type(response.value)}")
                print(f"   Has slot: {hasattr(response.value, 'slot')}")
                print(f"   Has meta: {hasattr(response.value, 'meta')}")
                if hasattr(response.value, 'slot'):
                    print(f"   Slot: {response.value.slot}")
                if hasattr(response.value, 'meta'):
                    print(f"   Meta: {response.value.meta}")
                    if response.value.meta:
                        print(f"   Error: {response.value.meta.err}")
        except Exception as e:
            print(f"   ❌ Failed: {e}")
        
        # Test Method 2: With TxOpts
        print("\n🧪 Method 2: With TxOpts")
        try:
            opts = TxOpts(
                encoding="json",
                commitment=Commitment("finalized"),
                max_supported_transaction_version=0
            )
            response = client.get_transaction(sig_obj, opts=opts)
            print(f"   Response: {response}")
            print(f"   Has value: {response.value is not None}")
            if response.value:
                print(f"   Value type: {type(response.value)}")
                print(f"   Has slot: {hasattr(response.value, 'slot')}")
                print(f"   Has meta: {hasattr(response.value, 'meta')}")
        except Exception as e:
            print(f"   ❌ Failed: {e}")
        
        # Test Method 3: Alternative syntax
        print("\n🧪 Method 3: Alternative parameters")
        try:
            response = client.get_transaction(sig_obj, encoding="json", commitment="finalized")
            print(f"   Response: {response}")
            print(f"   Has value: {response.value is not None}")
            if response.value:
                print(f"   Value type: {type(response.value)}")
        except Exception as e:
            print(f"   ❌ Failed: {e}")
            
    except ImportError as e:
        print(f"❌ Import error: {e}")
    except Exception as e:
        print(f"❌ Unexpected error: {e}")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    test_solana_client()