from django.urls import path

from . import views

urlpatterns = [
    path('', views.index),
    path('token', views.token),
    path('contract', views.contract_info),
    path('blackjack', views.create_blackjack),
    path('blackjack/<int:game_id>/', views.play_blackjack),
]
