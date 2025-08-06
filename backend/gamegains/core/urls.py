from django.urls import path

from . import views

urlpatterns = [
    # System endpoints
    path('', views.index),
    path('token', views.token),
    path('contract', views.contract_info),
    
    # Game endpoints
    path('blackjack', views.create_blackjack),
    path('blackjack/<int:game_id>/', views.play_blackjack),
    
    # Authentication endpoints
    path('auth/register/', views.register),
    path('auth/login/', views.login),
    path('auth/logout/', views.logout),
    path('auth/profile/', views.user_profile),
    path('auth/link-wallet/', views.link_wallet),
    path('auth/wallet-login/', views.wallet_login),
]
