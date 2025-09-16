from django.urls import path

from . import views

urlpatterns = [
    # System endpoints
    path('', views.index),
    path('token', views.token),
    path('contract', views.contract_info),
    
    # Game endpoints
    path('blackjack/active', views.get_active_blackjack),
    path('blackjack', views.create_blackjack),
    path('blackjack/<int:game_id>/', views.play_blackjack),
    
    # Authentication endpoints
    path('auth/register/', views.register),
    path('auth/login/', views.login),
    path('auth/logout/', views.logout),
    path('auth/profile/', views.user_profile),
    path('auth/link-wallet/', views.link_wallet),
    path('auth/wallet-login/', views.wallet_login),
    
    # Gaming wallet endpoints
    path('auth/gaming-wallet/balance/', views.gaming_wallet_balance),
    path('auth/gaming-wallet/verify-transfer/', views.verify_transfer_to_gaming_wallet),
    path('auth/gaming-wallet/cash-out/', views.cash_out_from_gaming_wallet),
    path('auth/gaming-wallet/info/', views.gaming_wallet_info),
]
